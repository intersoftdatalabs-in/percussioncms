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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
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
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Custom UDF registry (FN-02; parent #1690): extension discovery from {@code IPSUdfProcessor}
 * extensions, fail-closed registration validation, and invocation with resolved Value-system
 * arguments against a lightweight request-context proxy.
 */
@DisplayName("Pipeline UDF registry (FN-02)")
class PSPipelineUdfRegistryTest {

  @BeforeEach
  @AfterEach
  void clearRegistry() {
    PSPipelineUdfRegistry.clear();
  }

  @Test
  @DisplayName("register validates names, built-in shadowing, and arity")
  void register_validation() {
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineUdfRegistry.register(
                new PSPipelineUdfRegistry.UdfDescriptor("upper", null, "x", 0, 0, false),
                (v, a, c, r) -> v));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineUdfRegistry.register(
                new PSPipelineUdfRegistry.UdfDescriptor("bad name", null, "x", 0, 0, false),
                (v, a, c, r) -> v));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineUdfRegistry.register(
                new PSPipelineUdfRegistry.UdfDescriptor("swap", null, "x", 2, 1, false),
                (v, a, c, r) -> v));
    PSPipelineUdfRegistry.register(
        new PSPipelineUdfRegistry.UdfDescriptor("Trimmed", null, "case-normalized", 0, 0, false),
        (v, a, c, r) -> v);
    assertNotNull(PSPipelineUdfRegistry.find("trimmed"));
    assertTrue(PSPipelineUdfRegistry.unregister("TRIMMED"));
    assertNull(PSPipelineUdfRegistry.find("trimmed"));
  }

  @Test
  @DisplayName("discover registers extension-backed UDFs and invoke calls processUdf")
  void discover_andInvokeExtensionBackedUdf() throws Exception {
    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    PSExtensionRef ref = mock(PSExtensionRef.class);
    when(ref.getExtensionName()).thenReturn("dateAdjust");
    when(ref.getFQN()).thenReturn("Java/global/percussion/udf/dateAdjust");
    IPSExtensionDef def = mock(IPSExtensionDef.class);
    when(def.getInitParameter("com.percussion.user.description")).thenReturn("Adjust a date");
    Iterator<String> params = List.of("date", "years", "months").iterator();
    when(def.getRuntimeParameterNames()).thenReturn(params);
    IPSUdfProcessor processor = mock(IPSUdfProcessor.class);
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of(ref).iterator());
    when(manager.getExtensionDef(ref)).thenReturn(def);
    when(manager.prepareExtension(eq(ref), eq(null))).thenReturn(processor);
    when(processor.processUdf(any(Object[].class), any(IPSRequestContext.class)))
        .thenAnswer(
            invocation -> {
              Object[] args = invocation.getArgument(0);
              IPSRequestContext ctx = invocation.getArgument(1);
              assertEquals("2026-01-01", args[0]);
              assertEquals("1", args[1]);
              assertEquals("nate", ctx.getParameter("user"));
              return "adjusted";
            });

    assertEquals(1, PSPipelineUdfRegistry.discover(manager));
    PSPipelineUdfRegistry.UdfDescriptor descriptor = PSPipelineUdfRegistry.find("dateadjust");
    assertNotNull(descriptor);
    assertTrue(descriptor.extensionBacked());
    assertEquals("Adjust a date", descriptor.description());
    assertEquals("Java/global/percussion/udf/dateAdjust", descriptor.extensionName());
    // 3 declared runtime params -> value occupies param 0, so up to 2 arguments.
    assertEquals(2, descriptor.maxArgs());

    PipelineExecuteRequest request = PipelineExecuteRequest.empty();
    request.setParams(Map.of("user", "nate"));
    Object result =
        PSPipelineMappingEvaluator.applyTransform(
            "dateAdjust", List.of("1"), "2026-01-01", Map.of(), request);
    assertEquals("adjusted", result);

    ArgumentCaptor<Object[]> captor = ArgumentCaptor.forClass(Object[].class);
    org.mockito.Mockito.verify(processor)
        .processUdf(captor.capture(), any(IPSRequestContext.class));
    // Declared 3 runtime params (date, years, months): omitted month slot is padded with null.
    assertEquals(3, captor.getValue().length);
    assertEquals(null, captor.getValue()[2]);

    // Re-discovery with no installed UDF extensions removes stale extension-backed entries.
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of().iterator());
    assertEquals(0, PSPipelineUdfRegistry.discover(manager));
    assertNull(PSPipelineUdfRegistry.find("dateadjust"));
  }

  @Test
  @DisplayName("discover never overwrites an explicitly registered in-code UDF")
  void discover_retainsExplicitRegistrationOnNameCollision() throws Exception {
    PSPipelineUdfRegistry.register(
        new PSPipelineUdfRegistry.UdfDescriptor("dateAdjust", null, "in-code adjust", 0, 1, false),
        (value, args, context, request) -> "in-code");
    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    PSExtensionRef ref = mock(PSExtensionRef.class);
    when(ref.getExtensionName()).thenReturn("dateAdjust");
    when(ref.getFQN()).thenReturn("Java/global/percussion/udf/dateAdjust");
    IPSExtensionDef def = mock(IPSExtensionDef.class);
    when(def.getInitParameter("com.percussion.user.description")).thenReturn("extension adjust");
    when(def.getRuntimeParameterNames()).thenReturn(List.<String>of().iterator());
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of(ref).iterator());
    when(manager.getExtensionDef(ref)).thenReturn(def);

    PSPipelineUdfRegistry.discover(manager);

    PSPipelineUdfRegistry.UdfDescriptor kept = PSPipelineUdfRegistry.find("dateAdjust");
    assertNotNull(kept);
    assertTrue(!kept.extensionBacked(), "explicit registration must be retained");
    assertEquals("in-code adjust", kept.description());
    assertEquals(
        "in-code",
        PSPipelineUdfRegistry.invoke("dateAdjust", null, List.of(), Map.of(), null));
  }

  @Test
  @DisplayName("extension invocation pads omitted optional parameters with null slots")
  void invokeExtension_padsDeclaredParameterSlots() throws Exception {
    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    PSExtensionRef ref = mock(PSExtensionRef.class);
    when(ref.getExtensionName()).thenReturn("dateDiff");
    when(ref.getFQN()).thenReturn("Java/global/percussion/udf/dateDiff");
    IPSExtensionDef def = mock(IPSExtensionDef.class);
    when(def.getInitParameter("com.percussion.user.description")).thenReturn("diff dates");
    when(def.getRuntimeParameterNames()).thenReturn(List.of("first", "second").iterator());
    IPSUdfProcessor processor = mock(IPSUdfProcessor.class);
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of(ref).iterator());
    when(manager.getExtensionDef(ref)).thenReturn(def);
    when(manager.prepareExtension(eq(ref), eq(null))).thenReturn(processor);
    when(processor.processUdf(any(Object[].class), any(IPSRequestContext.class)))
        .thenAnswer(
            invocation -> {
              Object[] args = invocation.getArgument(0);
              assertEquals(2, args.length);
              assertEquals("2026-01-01", args[0]);
              assertEquals(null, args[1]);
              return "ok";
            });

    PSPipelineUdfRegistry.discover(manager);
    Object result =
        PSPipelineMappingEvaluator.applyTransform(
            "dateDiff", List.of(), "2026-01-01", Map.of(), PipelineExecuteRequest.empty());
    assertEquals("ok", result);
  }

  @Test
  @DisplayName("udf: prefix addresses extension UDFs that collide with built-in transform names")
  void udfPrefix_addressesCollidingExtensionUdf() throws Exception {
    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    PSExtensionRef ref = mock(PSExtensionRef.class);
    when(ref.getExtensionName()).thenReturn("add");
    when(ref.getFQN()).thenReturn("Java/global/percussion/udf/add");
    IPSExtensionDef def = mock(IPSExtensionDef.class);
    when(def.getInitParameter("com.percussion.user.description")).thenReturn("Adds operands");
    when(def.getRuntimeParameterNames()).thenReturn(List.of("left", "right").iterator());
    IPSUdfProcessor processor = mock(IPSUdfProcessor.class);
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of(ref).iterator());
    when(manager.getExtensionDef(ref)).thenReturn(def);
    when(manager.prepareExtension(eq(ref), eq(null))).thenReturn(processor);
    when(processor.processUdf(any(Object[].class), any(IPSRequestContext.class))).thenReturn(5.0);

    PSPipelineUdfRegistry.discover(manager);

    assertNotNull(PSPipelineUdfRegistry.find("udf:add"));
    assertTrue(PSPipelineUdfRegistry.find("udf:add").extensionBacked());
    PSPipelineMappingEvaluator.validateTransform("udf:add", List.of("param:rate"));
    assertTrue(PSPipelineMappingEvaluator.isSupportedTransform("udf:add"));
    // Built-in arithmetic transform "add" still resolves to the built-in multi-arg form.
    assertEquals(
        0,
        new java.math.BigDecimal("6")
            .compareTo(
                (java.math.BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform("add", List.of("2", "4"), null)));
    // The prefixed name invokes the extension with value + resolved arg.
    assertEquals(5.0, PSPipelineMappingEvaluator.applyTransform("udf:add", List.of("2"), 3, null, null));
  }

  @Test
  @DisplayName("discover keeps in-code registrations and ignores null manager")
  void discover_preservesInCodeRegistrations() throws Exception {
    PSPipelineUdfRegistry.register(
        new PSPipelineUdfRegistry.UdfDescriptor("myudf", null, "kept", 0, 0, false),
        (v, a, c, r) -> v);
    assertEquals(0, PSPipelineUdfRegistry.discover(null));
    assertNotNull(PSPipelineUdfRegistry.find("myudf"));

    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of().iterator());
    PSPipelineUdfRegistry.discover(manager);
    assertNotNull(PSPipelineUdfRegistry.find("myudf"));
  }

  @Test
  @DisplayName("extension discovery failure surfaces a fail-closed error")
  void discover_failureFailsClosed() throws Exception {
    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    when(manager.getExtensionNames(any(), any(), any(), any()))
        .thenThrow(new com.percussion.extension.PSExtensionException("boom"));
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> PSPipelineUdfRegistry.discover(manager));
    assertTrue(ex.getMessage().contains("Could not list pipeline UDF extensions"), ex.getMessage());
  }
}
