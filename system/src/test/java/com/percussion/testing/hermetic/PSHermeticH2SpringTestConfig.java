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
package com.percussion.testing.hermetic;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSLocator;
import com.percussion.server.cache.PSCacheStatisticsSnapshot;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.filter.IPSFilterService;
import com.percussion.services.filter.impl.PSFilterManager;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.jms.IPSQueueSender;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.linkmanagement.IPSManagedLinkDao;
import com.percussion.services.linkmanagement.impl.PSManagedLinkDao;
import com.percussion.services.locking.IPSObjectLockService;
import com.percussion.services.locking.impl.PSObjectLockService;
import com.percussion.services.memory.IPSCacheAccess;
import com.percussion.services.schedule.IPSSchedulingService;
import com.percussion.services.schedule.impl.PSSchedulingService;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.impl.PSAclService;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.impl.PSSystemService;
import com.percussion.services.ui.IPSUiService;
import com.percussion.services.ui.impl.PSUiService;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.impl.PSWorkflowService;
import com.percussion.utils.jdbc.IPSDatasourceManager;
import com.percussion.utils.jdbc.PSJdbcUtils;
import jakarta.persistence.EntityManagerFactory;
import java.io.Serializable;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import javax.sql.DataSource;
import org.ehcache.CacheManager;
import org.h2.jdbcx.JdbcDataSource;
import org.quartz.Scheduler;
import org.quartz.SchedulerException;
import org.quartz.impl.StdSchedulerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.init.DatabasePopulatorUtils;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.core.io.ClassPathResource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;

/**
 * Hermetic H2/Spring integration-test harness for the {@code system} module (#9507 pilot).
 *
 * <p>Boots a private in-memory H2 database (unique name per context), seeds the schema from
 * {@code com/percussion/testing/hermetic/schema.sql} and baseline fixtures from {@code
 * com/percussion/testing/hermetic/fastforward-fixtures.sql}, and wires a real JPA/Hibernate
 * entity manager plus Spring transaction management for the restored Batch-3 service classes.
 *
 * <p>Non-database collaborators are Mockito fakes; the database layer is the real Hibernate
 * stack over H2 with the product {@code NON_KEYWORDS=VALUE,DAY} JDBC keyword setting. Extend the
 * {@code persistence.xml} managed-class list and the SQL seed scripts as #9451 restores the
 * remaining archived classes.
 */
@Configuration
@EnableTransactionManagement
public class PSHermeticH2SpringTestConfig {

  /** Classpath location of the hermetic persistence unit. */
  public static final String HERMETIC_PERSISTENCE_UNIT_LOCATION =
      "classpath*:com/percussion/testing/hermetic/persistence.xml";

  /** Name of the hermetic persistence unit. */
  public static final String HERMETIC_PERSISTENCE_UNIT = "percHermetic";

  /**
   * Creates the private in-memory H2 data source and seeds the schema plus FastForward fixtures.
   *
   * @return seeded data source, never {@code null}
   */
  @Bean
  public DataSource dataSource() {
    String dbName = "perc_hermetic_" + UUID.randomUUID().toString().replace("-", "");
    String serverFragment = "mem:" + dbName + ";DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE";
    String jdbcUrl = PSJdbcUtils.getJdbcUrl(PSJdbcUtils.H2_DRIVER, serverFragment);

    JdbcDataSource dataSource = new JdbcDataSource();
    dataSource.setURL(jdbcUrl);
    dataSource.setUser("sa");
    dataSource.setPassword("");

    seed(dataSource);
    return dataSource;
  }

  /**
   * Builds the hermetic JPA entity manager factory (H2 dialect, no DDL generation, no second-level
   * cache).
   *
   * @param dataSource seeded data source, never {@code null}
   * @return factory bean backed by the hermetic persistence unit
   */
  @Bean
  public LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource dataSource) {
    LocalContainerEntityManagerFactoryBean emf = new LocalContainerEntityManagerFactoryBean();
    emf.setDataSource(dataSource);
    emf.setPersistenceXmlLocation(HERMETIC_PERSISTENCE_UNIT_LOCATION);
    emf.setPersistenceUnitName(HERMETIC_PERSISTENCE_UNIT);

    HibernateJpaVendorAdapter adapter = new HibernateJpaVendorAdapter();
    adapter.setGenerateDdl(false);
    emf.setJpaVendorAdapter(adapter);
    emf.setJpaPropertyMap(
        Map.of(
            "hibernate.dialect", "org.hibernate.dialect.H2Dialect",
            "hibernate.hbm2ddl.auto", "none",
            "hibernate.cache.use_second_level_cache", "false",
            "hibernate.show_sql", "false",
            // Bean Validation is irrelevant to this harness and its EL provider is not on every
            // consuming module's test classpath (for example sitemanage).
            "jakarta.persistence.validation.mode", "none"));
    return emf;
  }

  /**
   * Spring transaction manager wired to the hermetic entity manager factory so {@code
   * @Transactional} service beans run real H2 transactions.
   *
   * @param entityManagerFactory hermetic entity manager factory, never {@code null}
   * @return JPA transaction manager
   */
  @Bean
  public PlatformTransactionManager transactionManager(EntityManagerFactory entityManagerFactory) {
    return new JpaTransactionManager(entityManagerFactory);
  }

  /**
   * Mocked datasource manager collaborator for service beans that only hold the reference.
   *
   * @return Mockito fake, never {@code null}
   */
  @Bean
  public IPSDatasourceManager hermeticDatasourceManager() {
    return mock(IPSDatasourceManager.class);
  }

  /**
   * GUID manager that hands out deterministic, unique ids from H2 persistence.
   *
   * <p>GUIDs carry a non-zero host id (1, the internal-use range) so {@link
   * com.percussion.services.guidmgr.data.PSGuid#longValue()} returns the full assembled value
   * rather than only the UUID; services such as {@code PSUiService} store the full design-GUID
   * value and compare it against {@code longValue()} (#9451).
   *
   * @return Mockito fake with a stateful {@code createGuid(PSTypeEnum)} answer
   */
  @Bean
  public IPSGuidManager hermeticGuidManager() {
    IPSGuidManager guidManager = mock(IPSGuidManager.class);
    AtomicLong nextId = new AtomicLong(1000L);
    when(guidManager.createGuid(any(PSTypeEnum.class)))
        .thenAnswer(
            invocation -> {
              PSTypeEnum type = invocation.getArgument(0);
              return new PSGuid(1L, type, nextId.getAndIncrement());
            });
    when(guidManager.makeGuid(anyLong(), any(PSTypeEnum.class)))
        .thenAnswer(
            invocation -> {
              long raw = invocation.getArgument(0);
              PSTypeEnum type = invocation.getArgument(1);
              return new PSGuid(type, raw);
            });
    when(guidManager.makeGuid(anyLong(), any(PSTypeEnum.class), anyBoolean()))
        .thenAnswer(
            invocation -> {
              long raw = invocation.getArgument(0);
              PSTypeEnum type = invocation.getArgument(1);
              boolean forceType = invocation.getArgument(2);
              return new PSGuid(type, raw, forceType);
            });
    when(guidManager.makeGuid(any(PSLocator.class)))
        .thenAnswer(
            invocation -> {
              PSLocator locator = invocation.getArgument(0);
              return new PSLegacyGuid(locator);
            });
    when(guidManager.getHostId()).thenReturn(1L);
    when(guidManager.createId(anyString()))
        .thenAnswer(invocation -> (int) nextId.getAndIncrement());
    return guidManager;
  }

  /**
   * Map-backed cache-access fake for the real workflow service bean (#9759). The production
   * {@code PSWorkflowService} caches loaded workflow aggregates by GUID in the {@code workflow}
   * region and evicts on save; this fake preserves those identity/eviction semantics without an
   * EhCache manager.
   *
   * @return fake cache accessor, never {@code null}
   */
  @Bean
  public IPSCacheAccess hermeticCacheAccess() {
    return new HermeticCacheAccess();
  }

  /**
   * Real {@link PSWorkflowService} bean wired to the hermetic entity manager, Spring transactions,
   * the GUID manager and the map-backed cache fake (the production bean id {@code
   * sys_workflowService}). Restores the archived workflow-service CRUD coverage (#9759). This bean
   * also serves as the workflow-service collaborator of the system service bean.
   *
   * @param cacheAccess map-backed cache fake
   * @param guidManager hermetic GUID manager
   * @return transactional workflow service bean
   */
  @Bean(name = "sys_workflowService")
  public IPSWorkflowService workflowService(IPSCacheAccess cacheAccess, IPSGuidManager guidManager) {
    return new PSWorkflowService(cacheAccess, guidManager);
  }

  /**
   * Minimal region/key map implementing {@link IPSCacheAccess} for the hermetic harness. TTL/TTI
   * and statistics are inert: no restored class exercises them.
   */
  static final class HermeticCacheAccess implements IPSCacheAccess {
    private final ConcurrentHashMap<String, Serializable> cache = new ConcurrentHashMap<>();

    private static String compositeKey(Serializable key, String region) {
      return region + "\0" + key;
    }

    @Override
    public void save(Serializable key, Serializable data, String region) {
      cache.put(compositeKey(key, region), data);
    }

    @Override
    public Optional<Serializable> get(Serializable key, String region) {
      return Optional.ofNullable(cache.get(compositeKey(key, region)));
    }

    @Override
    public void evict(Serializable key, String region) {
      cache.remove(compositeKey(key, region));
    }

    @Override
    public void clear() {
      cache.clear();
    }

    @Override
    public void clear(String region) {
      cache.keySet().removeIf(composite -> composite.startsWith(region + "\0"));
    }

    @Override
    public void clearRelationships() {
      // No relationship caches in the hermetic harness.
    }

    @Override
    public List<PSCacheStatisticsSnapshot> getStatistics() {
      return List.of();
    }

    @Override
    public boolean setTimeToIdle(Serializable key, String region, int timeToIdleSeconds) {
      return false;
    }

    @Override
    public boolean setTimeToLive(Serializable key, String region, int timeToLiveSeconds) {
      return false;
    }

    @Override
    public CacheManager getManager() {
      return null;
    }
  }

  /**
   * Mocked legacy CMS object manager collaborator for the system service bean.
   *
   * @return Mockito fake, never {@code null}
   */
  @Bean
  public IPSCmsObjectMgr hermeticCmsObjectMgr() {
    return mock(IPSCmsObjectMgr.class);
  }

  /**
   * Mocked email queue sender required by {@code PSSystemService#setEmailSender} (produces a
   * notification queue message; never invoked by the CRUD path).
   *
   * @return Mockito fake, never {@code null}
   */
  @Bean(name = "sys_emailQueueSender")
  public IPSQueueSender hermeticEmailQueueSender() {
    return mock(IPSQueueSender.class);
  }

  /**
   * Real {@link PSSystemService} bean wired to the hermetic entity manager and Spring
   * transactions (the production bean id {@code sys_systemService}).
   *
   * @param datasourceManager mocked datasource manager
   * @param guidManager hermetic GUID manager
   * @param workflowService real hermetic workflow service bean
   * @param cmsObjectMgr mocked legacy CMS object manager
   * @return transactional system service bean
   */
  @Bean(name = "sys_systemService")
  public IPSSystemService systemService(
      IPSDatasourceManager datasourceManager,
      IPSGuidManager guidManager,
      IPSWorkflowService workflowService,
      IPSCmsObjectMgr cmsObjectMgr) {
    return new PSSystemService(datasourceManager, guidManager, workflowService, cmsObjectMgr);
  }

  /**
   * Real {@link PSUiService} bean wired to the hermetic entity manager and Spring transactions
   * (the production bean id {@code sys_uiService}); restores the archived hierarchy-node CRUD
   * coverage (#9451).
   *
   * @return transactional UI service bean
   */
  @Bean(name = "sys_uiService")
  public IPSUiService uiService() {
    return new PSUiService();
  }

  /**
   * Real {@link PSFilterManager} bean wired to the hermetic entity manager and Spring transactions
   * (the production bean id {@code sys_filtermanager}); restores the archived filter-service CRUD
   * coverage (#9760).
   *
   * @return transactional filter service bean
   */
  @Bean(name = "sys_filtermanager")
  public IPSFilterService filterManager() {
    return new PSFilterManager();
  }

  /**
   * In-memory Quartz scheduler for the hermetic scheduling service (RAM job store, unique instance
   * name per context so parallel test contexts never collide).
   *
   * @return started on demand by the scheduling service, shut down with the Spring context
   * @throws SchedulerException if Quartz cannot initialize the in-memory scheduler
   */
  @Bean(destroyMethod = "shutdown")
  public Scheduler hermeticScheduler() throws SchedulerException {
    Properties properties = new Properties();
    properties.setProperty(
        "org.quartz.scheduler.instanceName",
        "percHermetic_" + UUID.randomUUID().toString().replace("-", ""));
    properties.setProperty("org.quartz.scheduler.instanceId", "AUTO");
    properties.setProperty("org.quartz.threadPool.class", "org.quartz.simpl.SimpleThreadPool");
    properties.setProperty("org.quartz.threadPool.threadCount", "1");
    properties.setProperty("org.quartz.jobStore.class", "org.quartz.simpl.RAMJobStore");
    return new StdSchedulerFactory(properties).getScheduler();
  }

  /**
   * Real {@link PSSchedulingService} bean wired to the hermetic entity manager, Spring transactions
   * and the in-memory Quartz scheduler (the production bean id {@code sys_schedulingService}).
   * Restores the archived scheduling/notification-template/task-log CRUD coverage (#9451).
   *
   * @param scheduler in-memory Quartz scheduler, never {@code null}
   * @return transactional scheduling service bean
   */
  @Bean(name = "sys_schedulingService")
  public IPSSchedulingService schedulingService(Scheduler scheduler) {
    PSSchedulingService service = new PSSchedulingService();
    service.setScheduler(scheduler);
    return service;
  }

  /**
   * Real {@link PSObjectLockService} bean wired to the hermetic entity manager and Spring
   * transactions (the production bean id {@code sys_lockingService}). Restores the archived
   * object-lock service coverage (#9669).
   *
   * @return transactional object lock service bean
   */
  @Bean(name = "sys_lockingService")
  public IPSObjectLockService lockingService() {
    return new PSObjectLockService();
  }

  /**
   * Real {@link PSManagedLinkDao} bean wired to the hermetic entity manager, Spring transactions
   * and the harness GUID manager (the production bean id {@code sys_managedLinkDao}). Restores
   * the archived managed-link DAO coverage (#9669).
   *
   * @param guidManager hermetic GUID manager providing managed-link ids
   * @return transactional managed link DAO bean
   */
  @Bean(name = "sys_managedLinkDao")
  public IPSManagedLinkDao managedLinkDao(IPSGuidManager guidManager) {
    PSManagedLinkDao dao = new PSManagedLinkDao();
    dao.setGuidManager(guidManager);
    return dao;
  }

  /**
   * Real {@link PSAclService} bean wired to the hermetic entity manager and Spring transactions
   * (the production bean id {@code sys_aclService}). Restores the archived ACL CRUD, community
   * visibility and bulk-load coverage (#9636).
   *
   * @return transactional ACL service bean
   */
  @Bean(name = "sys_aclService")
  public IPSAclService aclService() {
    return new PSAclService();
  }

  private static void seed(DataSource dataSource) {
    ResourceDatabasePopulator populator =
        new ResourceDatabasePopulator(
            new ClassPathResource("com/percussion/testing/hermetic/schema.sql"),
            new ClassPathResource("com/percussion/testing/hermetic/fastforward-fixtures.sql"));
    populator.setSqlScriptEncoding("UTF-8");
    DatabasePopulatorUtils.execute(populator, dataSource);
  }
}
