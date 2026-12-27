/*
 * Copyright 1999-2025 Percussion Software, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under the License
 * is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express
 * or implied.
 *
 * See the License for the specific language governing permissions and limitations under the
 * License.
 */
package com.percussion.design.objectstore.server;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSObjectFactory;
import com.percussion.error.PSException;
import com.percussion.utils.io.PathUtils;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.SecureRandom;
import java.util.ArrayList;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Multithreading tests for the lock manager implementation. Set up some fake applications to lock,
 * then spawn a bunch of threads that attempt to acquire locks with different parameters.
 */
public class PSXmlObjectStoreLockManagerTest {

  private static final Logger log = LogManager.getLogger(PSXmlObjectStoreLockManagerTest.class);

  @TempDir public Path temporaryFolder;

  private String originalRxDeployDir;

  public PSXmlObjectStoreLockManagerTest() {}

  @BeforeEach
  public void setRxDeployDir() {
    originalRxDeployDir = System.getProperty(PathUtils.DEPLOY_DIR_PROP);
    System.setProperty(PathUtils.DEPLOY_DIR_PROP, temporaryFolder.toAbsolutePath().toString());
    PathUtils.clearRxDir();
  }

  @AfterEach
  public void restoreRxDeployDir() {
    if (originalRxDeployDir != null) {
      System.setProperty(PathUtils.DEPLOY_DIR_PROP, originalRxDeployDir);
    } else {
      System.clearProperty(PathUtils.DEPLOY_DIR_PROP);
    }
    PathUtils.clearRxDir();
  }

  @Test
  public void testThreads() throws Exception {
    int numThreads = 5;
    int numTimes = 5;
    SecureRandom rand = new SecureRandom();

    Path lockDirPath = temporaryFolder.resolve(Paths.get("Temp", "Testing", "TestLocks"));
    java.nio.file.Files.createDirectories(lockDirPath);
    File lockDir = lockDirPath.toFile();

    IPSObjectStoreLockManager locker = new PSXmlObjectStoreLockManager(lockDir);

    ArrayList threads = new ArrayList(numThreads * 2);

    for (int i = 0; i < numThreads; i++) {
      threads.add(new Thread(new AppLockTest("testApp", locker, numTimes, rand.nextDouble())));
      threads.add(new Thread(new AppLockTest("testApp_2", locker, numTimes, rand.nextDouble())));
    }

    for (int i = 0; i < threads.size(); i++) {
      ((Thread) threads.get(i)).start();
    }

    for (int i = 0; i < threads.size(); i++) {
      ((Thread) threads.get(i)).join();
    }
  }

  public void doAssert(String msg, boolean cond) {
    assertTrue(cond, msg);
  }

  /** Test {@link PSServerXmlObjectStore.RecoverableFile} class */
  @Test
  public void testBackFile() throws IOException, PSException {
    PSServerXmlObjectStore.RecoverableFile dirBkup;

    Path newAppDirPath = temporaryFolder.resolve(Paths.get("Temp", "TestDirDest"));
    Path appDirPath = temporaryFolder.resolve(Paths.get("Temp", "TestDir"));

    // clean destination if it exists
    Files.createDirectories(newAppDirPath);
    dirBkup = new PSServerXmlObjectStore.RecoverableFile(newAppDirPath.toFile());
    assertTrue(dirBkup.delete());
    assertFalse(newAppDirPath.toFile().exists());

    // create the source directory that will be backed up
    Files.createDirectories(appDirPath);
    File appDir = appDirPath.toFile();
    File newAppDir = newAppDirPath.toFile();

    dirBkup = new PSServerXmlObjectStore.RecoverableFile(appDir);
    assertFalse(appDir.exists(), "source should be renamed to backup");

    // test rename of backup to a new destination
    boolean renamed = dirBkup.renameTo(newAppDir);
    assertTrue(renamed);
    assertTrue(newAppDir.exists());
    assertFalse(appDir.exists());

    // test recover moves the backup back to the original source location
    boolean recovered = dirBkup.recover();
    assertTrue(recovered);
    assertTrue(appDir.exists());
    assertFalse(newAppDir.exists());

    // second recover is a no-op because the backup was already restored
    assertFalse(dirBkup.recover());

    // construct again (moves appDir aside) and test delete of the backup
    dirBkup = new PSServerXmlObjectStore.RecoverableFile(appDir);
    assertFalse(appDir.exists());
    boolean deleted = dirBkup.delete();
    assertTrue(deleted);
    assertFalse(appDir.exists());

    // has already been deleted
    assertFalse(dirBkup.delete());
  }

  class AppLockTest extends PSObjectFactory implements Runnable {
    public AppLockTest(
        String appName, IPSObjectStoreLockManager locker, int numTimes, double releaseProb) {
      m_appName = appName;
      m_locker = locker;
      m_numTimes = numTimes;
      m_releaseProb = releaseProb;
    }

    public void run() {
      try {
        SecureRandom rand = new SecureRandom();
        PSApplication testApp = PSObjectFactory.createApplication();
        testApp.setName(m_appName);
        while (m_numTimes-- > 0) {
          Object lockKey = m_locker.getLockKey(testApp, m_locker.LOCKTYPE_EXCLUSIVE);

          PSXmlObjectStoreLockManagerTest.this.doAssert("" + lockKey, null != lockKey);

          PSXmlObjectStoreLockerId id =
              new PSXmlObjectStoreLockerId(
                  "" + Thread.currentThread(),
                  false,
                  "session" + Thread.currentThread().hashCode());

          boolean didLock =
              m_locker.acquireLock(
                  id, lockKey, rand.nextInt(100) + 10, rand.nextInt(200) + 10, null);
          if (!didLock) {
            System.err.println(Thread.currentThread().toString() + " timed out.");
          } else {
            System.err.println(Thread.currentThread().toString() + " acquired lock.");
            if (rand.nextDouble() < m_releaseProb) {
              m_locker.releaseLock(id, lockKey);
              System.err.println(Thread.currentThread().toString() + " released lock.");
            }
          }
        }
      } catch (Throwable t) {
        log.error(t.getMessage());
        log.debug(t.getMessage(), t);
        PSXmlObjectStoreLockManagerTest.this.doAssert("Caught exception: " + t.toString(), false);
      }
    }

    private int m_numTimes;
    private String m_appName;
    private IPSObjectStoreLockManager m_locker;
    private double m_releaseProb;
  }
}
