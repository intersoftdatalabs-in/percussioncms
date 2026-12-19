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

import com.percussion.services.pipeline.http.PSPipelineHttpAdapter;
import com.percussion.services.pipeline.notify.PSPipelineNotifierDispatcher;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

/**
 * Thread-safe locator for {@link IPSPipelineRuntimeService}.
 *
 * <p>Default production wiring is HTTP-capable (loopback/local fixture) with an unconfigured SQL
 * adapter. Tests may {@link #setPipelineRuntimeService(IPSPipelineRuntimeService)} to inject H2.
 */
public final class PSPipelineRuntimeServiceLocator {

  private static final AtomicReference<IPSPipelineRuntimeService> SERVICE = new AtomicReference<>();

  private PSPipelineRuntimeServiceLocator() {}

  /**
   * @return configured runtime service (lazy default includes HTTP adapter)
   */
  public static IPSPipelineRuntimeService getPipelineRuntimeService() {
    IPSPipelineRuntimeService svc = SERVICE.get();
    if (svc == null) {
      synchronized (PSPipelineRuntimeServiceLocator.class) {
        svc = SERVICE.get();
        if (svc == null) {
          svc =
              new PSPipelineRuntimeService(
                  PSPipelineIrServiceLocator.getPipelineIrService(),
                  new UnconfiguredSqlAdapter(),
                  new PSPipelineHttpAdapter(),
                  (Function<String, IPSPipelineSqlAdapter>) null,
                  new PSPipelineNotifierDispatcher());
          SERVICE.set(svc);
        }
      }
    }
    return svc;
  }

  /**
   * Production runtime with datasource routing (parent #1690, BDT slice): a SQL resource whose
   * backend tank carries an allow-listed {@code datasourceId} executes on the adapter the
   * resolver returns for that id; a {@code null} resolution fails closed. Tanks without a
   * datasource id keep the unconfigured default adapter (same legacy behavior as {@link
   * #getPipelineRuntimeService()}).
   *
   * <p>The resolver owns the allow-list lookup; this locator never reads JDBC URLs or
   * credentials.
   *
   * @param datasourceAdapterResolver maps an allow-listed datasource id to its SQL adapter, or
   *     {@code null} when the id is unknown/disallowed; never {@code null}
   * @return a new runtime service wired with the resolver
   */
  public static IPSPipelineRuntimeService createPipelineRuntimeService(
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver) {
    Objects.requireNonNull(datasourceAdapterResolver, "datasourceAdapterResolver");
    return new PSPipelineRuntimeService(
        PSPipelineIrServiceLocator.getPipelineIrService(),
        new UnconfiguredSqlAdapter(),
        new PSPipelineHttpAdapter(),
        datasourceAdapterResolver,
        new PSPipelineNotifierDispatcher());
  }

  /**
   * Override for tests / bootstrap. Pass {@code null} to clear.
   *
   * @param service replacement or {@code null}
   */
  public static void setPipelineRuntimeService(IPSPipelineRuntimeService service) {
    SERVICE.set(service);
  }

  /**
   * SQL path placeholder when no CMS datasource is wired. HTTP execute does not use this adapter.
   */
  static final class UnconfiguredSqlAdapter implements IPSPipelineSqlAdapter {
    @Override
    public List<Map<String, Object>> query(PSPipelineSqlPlan plan) throws PSPipelineIrException {
      throw new PSPipelineIrException("SQL pipeline adapter is not configured");
    }

    @Override
    public int update(PSPipelineSqlPlan plan) throws PSPipelineIrException {
      throw new PSPipelineIrException("SQL pipeline adapter is not configured");
    }

    @Override
    public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode)
        throws PSPipelineIrException {
      throw new PSPipelineIrException("SQL pipeline adapter is not configured");
    }
  }
}
