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
package com.intsof.percussioncms.doctor.rxfix;

import java.util.Iterator;
import java.util.ServiceConfigurationError;
import java.util.ServiceLoader;

/**
 * Loads the {@link DoctorRxFixEngine} implementation from the runtime classpath.
 *
 * <p>Resolution order: the {@value #ENGINE_PROPERTY} system property (fully-qualified class name),
 * {@link ServiceLoader} providers, then the default server class {@value #DEFAULT_ENGINE_CLASS}.
 */
public final class DoctorRxFixEngineLoader {

  /** System property override for the engine implementation class name. */
  public static final String ENGINE_PROPERTY = "perc.doctor.rxfix.engine";

  /** Default implementation shipped in the CMS sitemanage jar. */
  public static final String DEFAULT_ENGINE_CLASS = "com.percussion.doctor.PSDoctorRxFixEngine";

  private DoctorRxFixEngineLoader() {}

  /**
   * Resolve the RxFix engine for the current classpath.
   *
   * @return a ready-to-use engine (call {@link DoctorRxFixEngine#prepare} with the install root)
   * @throws IllegalStateException when no engine implementation is available
   */
  public static DoctorRxFixEngine load() {
    String override = System.getProperty(ENGINE_PROPERTY);
    if (override != null && !override.isBlank()) {
      return instantiate(override.trim());
    }
    try {
      ServiceLoader<DoctorRxFixEngine> loader = ServiceLoader.load(DoctorRxFixEngine.class);
      Iterator<DoctorRxFixEngine> iterator = loader.iterator();
      if (iterator.hasNext()) {
        return iterator.next();
      }
    } catch (ServiceConfigurationError e) {
      throw new IllegalStateException("Failed to load RxFix engine service provider", e);
    }
    try {
      return instantiate(DEFAULT_ENGINE_CLASS);
    } catch (IllegalStateException e) {
      throw new IllegalStateException(
          "RxFix engine is not on the classpath. Run perc-doctor from a CMS install so the"
              + " server libraries are available (bin/perc-doctor), or set -D"
              + ENGINE_PROPERTY
              + "=<class>.",
          e);
    }
  }

  private static DoctorRxFixEngine instantiate(String className) {
    try {
      Class<?> cls = Class.forName(className);
      Object instance = cls.getDeclaredConstructor().newInstance();
      if (!(instance instanceof DoctorRxFixEngine engine)) {
        throw new IllegalStateException(
            "Class " + className + " does not implement DoctorRxFixEngine");
      }
      return engine;
    } catch (IllegalStateException e) {
      throw e;
    } catch (ReflectiveOperationException | LinkageError e) {
      throw new IllegalStateException("Unable to load RxFix engine: " + className, e);
    }
  }
}
