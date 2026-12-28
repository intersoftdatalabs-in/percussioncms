// REFACTORED: CP-JAVA11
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
package com.percussion.utils;

import static com.percussion.test.TestAssertions.*;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/** Tests for PSNamedLockManager. */
public class PSNamedLockManagerTest {

  @Test
  public void testSingleThread() {
    var mgr = new PSNamedLockManager(5000);
    var name1 = "name1";
    var name2 = "name2";
    assertFalse(mgr.isLocked(name1));
    assertFalse(mgr.haveLock(name1));
    assertFalse(mgr.isLocked(name2));
    assertFalse(mgr.haveLock(name2));

    assertTrue(mgr.getLock(name1));
    assertTrue(mgr.isLocked(name1));
    assertTrue(mgr.haveLock(name1));
    assertFalse(mgr.isLocked(name2));
    assertFalse(mgr.haveLock(name2));

    assertTrue(mgr.getLock(name2));
    assertTrue(mgr.isLocked(name2));
    assertTrue(mgr.haveLock(name2));
    assertTrue(mgr.isLocked(name1));
    assertTrue(mgr.haveLock(name1));

    mgr.releaseLock(name1);
    assertFalse(mgr.isLocked(name1));
    assertFalse(mgr.haveLock(name1));
    assertTrue(mgr.isLocked(name2));
    assertTrue(mgr.haveLock(name2));

    mgr.releaseLock(name2);
    assertFalse(mgr.isLocked(name1));
    assertFalse(mgr.haveLock(name1));
    assertFalse(mgr.isLocked(name2));
    assertFalse(mgr.haveLock(name2));

    assertFalse(mgr.releaseLock(name1));
  }

  /**
   * Deterministic multi-threaded replacement for the former sleep-polling manual test (Batch G,
   * #9327). CountDownLatch hand-offs replace all correctness-relevant sleeps: thread A holds the
   * lock until thread B's timed attempt has provably failed, then releases so B can acquire it.
   */
  @Test
  public void testMultipleThreads() throws Exception {
    var mgr = new PSNamedLockManager(250);
    var name1 = "name1";

    var holderAcquired = new CountDownLatch(1);
    var contenderAttempted = new CountDownLatch(1);
    var releaseHolder = new CountDownLatch(1);
    var contenderFinished = new CountDownLatch(1);
    var holderGotLock = new AtomicBoolean(false);
    var contenderFirstAttempt = new AtomicBoolean(true);
    var contenderSecondAttempt = new AtomicBoolean(false);
    var failure = new AtomicReference<Throwable>();

    var holder =
        new Thread(
            () -> {
              try {
                holderGotLock.set(mgr.getLock(name1));
                holderAcquired.countDown();
                if (!releaseHolder.await(10, TimeUnit.SECONDS)) {
                  failure.compareAndSet(null, new AssertionError("holder release never signalled"));
                  return;
                }
                mgr.releaseLock(name1);
              } catch (Throwable t) {
                failure.compareAndSet(null, t);
              }
            },
            "lock-holder");
    holder.setDaemon(true);

    var contender =
        new Thread(
            () -> {
              try {
                if (!holderAcquired.await(10, TimeUnit.SECONDS)) {
                  failure.compareAndSet(null, new AssertionError("holder never acquired"));
                  return;
                }
                // Times out after the manager's 250ms wait because the holder still owns it.
                contenderFirstAttempt.set(mgr.getLock(name1));
                contenderAttempted.countDown();
                // Retry until the holder releases; the manager wait makes each attempt bounded.
                boolean acquired = false;
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
                while (!acquired && System.nanoTime() < deadline) {
                  acquired = mgr.getLock(name1);
                  if (!acquired && releaseHolder.getCount() > 0) {
                    // Holder has not been told to release yet; avoid a busy spin.
                    Thread.sleep(10);
                  }
                }
                contenderSecondAttempt.set(acquired);
                if (acquired) {
                  mgr.releaseLock(name1);
                }
              } catch (Throwable t) {
                failure.compareAndSet(null, t);
              } finally {
                contenderFinished.countDown();
              }
            },
            "lock-contender");
    contender.setDaemon(true);

    holder.start();
    contender.start();

    assertTrue(holderAcquired.await(10, TimeUnit.SECONDS), "holder did not acquire the lock");
    assertTrue(contenderAttempted.await(10, TimeUnit.SECONDS), "contender did not attempt");
    assertTrue(holderGotLock.get());
    assertFalse(contenderFirstAttempt.get(), "contender must not acquire a held lock");
    assertTrue(mgr.isLocked(name1));
    assertFalse(mgr.haveLock(name1), "main thread never held the lock");

    releaseHolder.countDown();
    assertTrue(contenderFinished.await(10, TimeUnit.SECONDS), "contender did not finish");
    holder.join(TimeUnit.SECONDS.toMillis(10));
    contender.join(TimeUnit.SECONDS.toMillis(10));

    assertEquals((Object) null, failure.get(), "worker thread failure");
    assertTrue(contenderSecondAttempt.get(), "contender must acquire after holder release");
    assertFalse(mgr.isLocked(name1));
  }
}
