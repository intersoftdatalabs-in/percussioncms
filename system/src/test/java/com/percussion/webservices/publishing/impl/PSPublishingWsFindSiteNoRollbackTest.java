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
package com.percussion.webservices.publishing.impl;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.services.filter.IPSFilterService;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.publishing.IPSPublishingWs;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.UnexpectedRollbackException;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.SimpleTransactionStatus;

/**
 * A missing site is a normal lookup outcome (#8864): {@code PSPublishingWs.findSite} throws
 * {@link PSErrorException} only for {@code OBJECT_NOT_FOUND_BY_NAME}, and callers such as {@code
 * PSSitePublishDao.findSummary} catch it to return null. The transaction advice must therefore not
 * mark the shared transaction rollback-only; otherwise the caller's commit fails with {@link
 * UnexpectedRollbackException}, which used to surface as an ERROR log in {@code
 * PSSiteTemplateService}.
 */
class PSPublishingWsFindSiteNoRollbackTest {

  @Test
  void findSiteDeclaresNoRollbackForNotFound() throws Exception {
    var tx =
        PSPublishingWs.class
            .getMethod("findSite", String.class)
            .getAnnotation(Transactional.class);
    assertNotNull(tx, "findSite(String) must declare method-level @Transactional");
    assertArrayEquals(new Class<?>[] {PSErrorException.class}, tx.noRollbackFor());
  }

  @Test
  void findSiteNotFoundCommitsInsteadOfRollingBack() {
    var txManager = new RecordingTransactionManager();
    var ws =
        transactionalProxy(
            newPublishingWs(),
            IPSPublishingWs.class,
            txManager,
            new AnnotationTransactionAttributeSource());

    assertThrows(PSErrorException.class, () -> ws.findSite("NoSuchSite"));

    assertTrue(txManager.committed, "not-found outcome must commit, not roll back");
    assertFalse(txManager.rolledBack, "not-found outcome must not roll back the transaction");
    assertFalse(txManager.rollbackOnly, "not-found outcome must not mark rollback-only");
  }

  @Test
  void findSiteNotFoundInNestedTransactionDoesNotPoisonCallerCommit() {
    var txManager = new RecordingTransactionManager();
    var ws =
        transactionalProxy(
            newPublishingWs(),
            IPSPublishingWs.class,
            txManager,
            new AnnotationTransactionAttributeSource());
    var loader =
        transactionalProxy(
            new SiteSummaryLoaderImpl(ws),
            SiteSummaryLoader.class,
            txManager,
            new AnnotationTransactionAttributeSource());

    assertNull(loader.findSummary("NoSuchSite"));

    assertFalse(
        txManager.rollbackOnly,
        "inner not-found must not mark the shared transaction rollback-only");
    assertTrue(txManager.committed, "outer caller must commit cleanly");
    assertFalse(txManager.rolledBack, "outer caller must not roll back");
  }

  private static PSPublishingWs newPublishingWs() {
    return new PSPublishingWs(
        mock(IPSPublisherService.class),
        mock(IPSFilterService.class),
        mock(IPSSiteManager.class),
        mock(IPSPubServerDao.class));
  }

  private static <T> T transactionalProxy(
      Object target,
      Class<T> iface,
      PlatformTransactionManager txManager,
      AnnotationTransactionAttributeSource attributeSource) {
    ProxyFactory factory = new ProxyFactory();
    factory.setTarget(target);
    factory.setInterfaces(iface);
    factory.addAdvice(new TransactionInterceptor(txManager, attributeSource));
    return iface.cast(factory.getProxy());
  }

  /** Mirrors the catch-and-return-null shape of {@code PSSitePublishDao.findSummary}. */
  interface SiteSummaryLoader {
    String findSummary(String name);
  }

  static final class SiteSummaryLoaderImpl implements SiteSummaryLoader {
    private final IPSPublishingWs publishWs;

    SiteSummaryLoaderImpl(IPSPublishingWs publishWs) {
      this.publishWs = publishWs;
    }

    @Override
    @Transactional(noRollbackFor = Exception.class)
    public String findSummary(String name) {
      try {
        return String.valueOf(publishWs.findSite(name));
      } catch (PSErrorException e) {
        return null;
      }
    }
  }

  /**
   * Minimal transaction manager reproducing the Spring nested-transaction contract: rollback of a
   * participating transaction marks the shared transaction rollback-only, and a later outer commit
   * then throws {@link UnexpectedRollbackException}.
   */
  static final class RecordingTransactionManager implements PlatformTransactionManager {
    private boolean active;
    boolean committed;
    boolean rolledBack;
    boolean rollbackOnly;

    @Override
    public TransactionStatus getTransaction(TransactionDefinition definition) {
      boolean isNew = !active;
      if (isNew) {
        active = true;
      }
      return new SimpleTransactionStatus(isNew);
    }

    @Override
    public void commit(TransactionStatus status) throws TransactionException {
      if (!status.isNewTransaction()) {
        return;
      }
      active = false;
      if (rollbackOnly) {
        rolledBack = true;
        throw new UnexpectedRollbackException(
            "Transaction silently rolled back because it has been marked as rollback-only");
      }
      committed = true;
    }

    @Override
    public void rollback(TransactionStatus status) throws TransactionException {
      if (status.isNewTransaction()) {
        active = false;
        rolledBack = true;
      } else {
        rollbackOnly = true;
      }
    }
  }
}
