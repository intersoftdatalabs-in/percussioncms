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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.services.pipeline.hooks;

import com.percussion.extension.IPSExtensionDef;
import com.percussion.extension.IPSExtensionManager;
import com.percussion.extension.PSExtensionRef;
import com.percussion.server.PSServer;
import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.model.PipelineHookIr;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.apache.commons.lang3.StringUtils;

/**
 * Default {@link IPSPipelineHookInvoker} for native pipelines (parent #1690, HOK-01..HOK-06,
 * FN-02).
 *
 * <p>Resolution order for a hook {@code extensionRef}:
 *
 * <ol>
 *   <li>Built-in native exits ({@link PSPipelineBuiltinExits}) and any custom exits supplied to
 *       the constructor.
 *   <li>A Java class name whose class implements {@link IPSPipelineLifecycleExit} (no-arg
 *       constructor) — native Java exits registered as plain classes.
 *   <li>A registered extension reference (classic FQN) whose extension definition carries a
 *       {@code className} init parameter implemented as {@link IPSPipelineLifecycleExit}.
 * </ol>
 *
 * <p>Classic {@code IPSRequestPreProcessor}/{@code IPSResultDocumentProcessor} implementations that
 * do not implement the native exit contract cannot execute in the JSON pipeline runtime; they fail
 * closed with a clear error, governed by the hook's {@code onError} policy (FAIL by default).
 */
public class PSPipelineDefaultHookInvoker implements IPSPipelineHookInvoker {

  private final Map<String, IPSPipelineLifecycleExit> builtins;
  private final Map<String, IPSPipelineLifecycleExit> classCache = new ConcurrentHashMap<>();

  public PSPipelineDefaultHookInvoker() {
    Map<String, IPSPipelineLifecycleExit> map = new LinkedHashMap<>(PSPipelineBuiltinExits.builtins());
    this.builtins = Map.copyOf(map);
  }

  /**
   * Test/extensibility constructor: custom exits merged over the built-ins.
   *
   * @param custom additional exit implementations keyed by extension reference, may be null
   */
  public PSPipelineDefaultHookInvoker(Map<String, IPSPipelineLifecycleExit> custom) {
    Map<String, IPSPipelineLifecycleExit> map = new LinkedHashMap<>(PSPipelineBuiltinExits.builtins());
    if (custom != null) {
      map.putAll(custom);
    }
    this.builtins = Map.copyOf(map);
  }

  @Override
  public void invoke(PipelineHookInvocation invocation) throws PSPipelineIrException {
    if (invocation == null || invocation.getHook() == null) {
      throw new PSPipelineIrException("Pipeline hook invocation is required");
    }
    PipelineHookIr hook = invocation.getHook();
    String ref = hook.getExtensionRef() != null ? hook.getExtensionRef().trim() : "";
    if (ref.isEmpty()) {
      throw new PSPipelineIrException("Pipeline hook extensionRef is required");
    }
    IPSPipelineLifecycleExit exit = resolveExit(ref);
    if (exit == null) {
      throw new PSPipelineIrException(
          "Unknown or incompatible pipeline lifecycle exit: '"
              + ref
              + "' (expected a built-in exit, a class implementing IPSPipelineLifecycleExit, or"
              + " an extension whose className implements IPSPipelineLifecycleExit)");
    }
    exit.execute(invocation);
  }

  private IPSPipelineLifecycleExit resolveExit(String ref) throws PSPipelineIrException {
    IPSPipelineLifecycleExit exit = builtins.get(ref);
    if (exit != null) {
      return exit;
    }
    IPSPipelineLifecycleExit cached = classCache.get(ref);
    if (cached != null) {
      return cached;
    }
    exit = loadClassExit(ref);
    if (exit != null) {
      classCache.put(ref, exit);
      return exit;
    }
    String className = resolveRegisteredExtensionClass(ref);
    if (className != null) {
      exit = loadClassExit(className);
      if (exit != null) {
        classCache.put(ref, exit);
      }
    }
    return exit;
  }

  /**
   * Instantiate a class implementing {@link IPSPipelineLifecycleExit} when the reference names one.
   *
   * @return exit instance, or {@code null} when the reference is not a loadable Java exit class
   */
  private static IPSPipelineLifecycleExit loadClassExit(String className) throws PSPipelineIrException {
    if (StringUtils.isBlank(className) || !className.contains(".") || className.contains("/")) {
      return null;
    }
    Class<?> clazz;
    try {
      ClassLoader loader =
          Thread.currentThread().getContextClassLoader() != null
              ? Thread.currentThread().getContextClassLoader()
              : PSPipelineDefaultHookInvoker.class.getClassLoader();
      clazz = Class.forName(className.trim(), false, loader);
    } catch (ClassNotFoundException | LinkageError e) {
      return null;
    }
    if (!IPSPipelineLifecycleExit.class.isAssignableFrom(clazz)
        || clazz.isInterface()
        || java.lang.reflect.Modifier.isAbstract(clazz.getModifiers())) {
      return null;
    }
    try {
      var ctor = clazz.getDeclaredConstructor();
      ctor.setAccessible(true);
      return (IPSPipelineLifecycleExit) ctor.newInstance();
    } catch (ReflectiveOperationException | RuntimeException e) {
      throw new PSPipelineIrException(
          "Failed to instantiate pipeline lifecycle exit class " + className, e);
    }
  }

  /**
   * Look up a registered extension definition's {@code className} init parameter when the server
   * extension manager is available. Returns null when unavailable or absent (never fails the
   * built-in/class path).
   */
  private static String resolveRegisteredExtensionClass(String ref) {
    if (!ref.contains("/")) {
      return null;
    }
    try {
      IPSExtensionManager manager = PSServer.getExtensionManager(null);
      if (manager == null) {
        return null;
      }
      PSExtensionRef extRef = new PSExtensionRef(ref);
      if (!manager.exists(extRef)) {
        return null;
      }
      IPSExtensionDef def = manager.getExtensionDef(extRef);
      if (def == null) {
        return null;
      }
      String className = def.getInitParameter("className");
      return StringUtils.isNotBlank(className) ? className.trim() : null;
    } catch (Exception | LinkageError e) {
      // Server/extension manager not initialized (unit tests, standalone runtime) — fall through.
      return null;
    }
  }
}
