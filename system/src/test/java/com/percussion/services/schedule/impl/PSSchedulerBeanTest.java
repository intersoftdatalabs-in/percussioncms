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
package com.percussion.services.schedule.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.utils.general.PSServiceConfigurationBean;
import com.percussion.utils.jdbc.IPSDatasourceManager;
import com.percussion.utils.jdbc.PSConnectionDetail;
import java.io.IOException;
import java.io.InputStream;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.quartz.Scheduler;
import org.quartz.SchedulerException;

/**
 * @author Andriy Palamarchuk
 */
public class PSSchedulerBeanTest {
  @Test
  public void testIsSingleton() {
    assertTrue(create().isSingleton());
  }

  @Test
  public void testGetObjectType() {
    assertEquals(Scheduler.class, create().getObjectType());
  }

  @Test
  public void testGetObject() throws Exception {
    final PSSchedulerBean bean =
        new PSSchedulerBean() {
          @Override
          void setConnectionProviderDatasourceManager() {
            // Disable this method, because datasource provider is global,
            // and it fails on an attempt to set datasource manager second time.
            // Also strip the JDBC-only properties that finishConfiguration()
            // just added: this test uses the in-memory RAMJobStore, which has
            // no tablePrefix/driverDelegateClass/dataSource setters and would
            // fail StdSchedulerFactory bean configuration otherwise (#9324).
            // This hook runs after finishConfiguration() and before the
            // factory is initialized, so the removal takes effect in time.
            Properties props = getQuartzProperties();
            props.remove("org.quartz.jobStore.tablePrefix");
            props.remove("org.quartz.jobStore.driverDelegateClass");
            props.remove("org.quartz.jobStore.dataSource");
          }
        };
    assertNull(bean.getObject());

    // Hermetic datasource detail (h2 driver) instead of the live Spring
    // datasource-manager locator bean (#9324): the bean only reads driver /
    // database / origin from this detail to qualify the Quartz table prefix
    // and select a driver delegate.
    IPSDatasourceManager datasourceManager = mock(IPSDatasourceManager.class);
    when(datasourceManager.getConnectionDetail(any()))
        .thenReturn(
            new PSConnectionDetail(
                "test-ds", "h2", null, null, "jdbc:h2:mem:quartztest"));

    bean.setQuartzProperties(getSampleQuartzProperties());
    bean.setDatasourceManager(datasourceManager);
    bean.setConfigurationBean(new PSServiceConfigurationBean());
    bean.afterPropertiesSet();
    try {
      assertTrue(bean.getObject() instanceof Scheduler);
    } finally {
      bean.destroy();
    }
  }

  /**
   * Generates Quartz properties from the default Quartz properties distributed with the library.
   *
   * @return the properties object. Never null.
   * @throws IOException on properties loading failure.
   */
  private Properties getSampleQuartzProperties() throws IOException {
    final Properties properties = new Properties();
    try (InputStream defaults =
        getClass().getClassLoader().getResourceAsStream("org/quartz/quartz.properties")) {
      if (defaults != null) {
        properties.load(defaults);
      }
    }
    properties.put("org.quartz.jobStore.tablePrefix", "PSX_Q");
    // In-memory job store: creating the Scheduler must not touch a database (#9324).
    properties.put("org.quartz.scheduler.instanceName", "PSSchedulerBeanTest");
    properties.put("org.quartz.jobStore.class", "org.quartz.simpl.RAMJobStore");
    properties.put("org.quartz.threadPool.threadCount", "1");
    return properties;
  }

  /**
   * Convenience method to create a scheduler factory.
   *
   * @return new scheduler factory, never null.
   */
  private PSSchedulerBean create() {
    return new PSSchedulerBean();
  }
}
