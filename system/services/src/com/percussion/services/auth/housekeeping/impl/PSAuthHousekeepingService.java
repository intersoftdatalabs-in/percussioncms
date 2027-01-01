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
package com.percussion.services.auth.housekeeping.impl;

import com.percussion.server.PSServer;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.system.utils.PSBaseBean;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import java.util.Properties;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.IntSupplier;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Scheduled background housekeeping for expired authentication and SSO state rows (#9842).
 *
 * <p>{@code PSX_AUTH_TOKEN}, {@code PSX_AUTH_LOGIN_TX}, and {@code PSX_MFA_TRUSTED_DEVICE} only
 * grew before this task existed (nothing in production called the purge methods on {@link
 * IPSAuthSecurityDao}), and {@code PSSsoStateStoreDao} only pruned its expired rows lazily on
 * writes. This service drives all four purge methods on a bounded, configurable cadence:
 *
 * <ul>
 *   <li>{@code auth.housekeeping.enabled} — {@code true} (default) runs the purge; {@code false}
 *       disables the scheduler.
 *   <li>{@code auth.housekeeping.intervalMinutes} — minutes between runs, clamped to {@code 1}–{@code 1440}
 *       (default {@code 60}).
 * </ul>
 *
 * <p>Both keys are read live on every tick, so a Configuration Catalog edit applies without a
 * restart. Each table purge is isolated: a failure is logged with the table name and exception
 * type only (counts, never tokens or PII) and never aborts the remaining purges or kills the
 * scheduler. {@link #shutdown()} stops the daemon thread when the Spring context closes.
 */
@PSBaseBean("sys_authHousekeeping")
public class PSAuthHousekeepingService {

  private static final Logger log = LogManager.getLogger(PSAuthHousekeepingService.class);

  public static final String PROP_ENABLED = "auth.housekeeping.enabled";

  public static final String PROP_INTERVAL_MINUTES = "auth.housekeeping.intervalMinutes";

  /** Default enabled state when {@code auth.housekeeping.enabled} is absent or invalid. */
  public static final boolean DEFAULT_ENABLED = true;

  /** Default cadence in minutes when {@code auth.housekeeping.intervalMinutes} is absent. */
  public static final int DEFAULT_INTERVAL_MINUTES = 60;

  /** Lower bound (inclusive) accepted for {@code auth.housekeeping.intervalMinutes}. */
  public static final int MIN_INTERVAL_MINUTES = 1;

  /** Upper bound (inclusive) accepted for {@code auth.housekeeping.intervalMinutes} (24 hours). */
  public static final int MAX_INTERVAL_MINUTES = 1440;

  /** Scheduler poll cadence; the configured interval is evaluated on each tick. */
  static final long TICK_SECONDS = 60L;

  /**
   * First tick delay after startup, so short-lived Spring test contexts never execute a purge
   * before they are closed.
   */
  static final long INITIAL_DELAY_SECONDS = 60L;

  /** Maximum wait for an in-flight purge during context shutdown. */
  static final long SHUTDOWN_AWAIT_SECONDS = 10L;

  private final Supplier<Properties> serverPropsSupplier;
  private final Clock clock;
  private final AtomicBoolean started = new AtomicBoolean();
  private volatile ScheduledExecutorService scheduler;
  private volatile Instant lastRun;

  @Autowired(required = false)
  private IPSAuthSecurityDao authSecurityDao;

  @Autowired(required = false)
  private IPSSsoStateStore ssoStateStore;

  public PSAuthHousekeepingService() {
    this(PSAuthHousekeepingService::defaultServerProperties, Clock.systemUTC());
  }

  /** Package-visible constructor for deterministic unit tests. */
  PSAuthHousekeepingService(Supplier<Properties> serverPropsSupplier, Clock clock) {
    this.serverPropsSupplier =
        Objects.requireNonNull(serverPropsSupplier, "serverPropsSupplier");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /** Optional collaborator injection; production Spring wiring supplies the DAO bean. */
  @Autowired(required = false)
  public void setAuthSecurityDao(IPSAuthSecurityDao authSecurityDao) {
    this.authSecurityDao = authSecurityDao;
  }

  /** Optional collaborator injection; production Spring wiring supplies the state store bean. */
  @Autowired(required = false)
  public void setSsoStateStore(IPSSsoStateStore ssoStateStore) {
    this.ssoStateStore = ssoStateStore;
  }

  /**
   * Starts the single daemon housekeeping thread once per instance. Invoked by Spring after
   * construction; tests may call it directly.
   */
  @PostConstruct
  public void start() {
    if (!started.compareAndSet(false, true)) {
      return;
    }
    ScheduledExecutorService executor =
        Executors.newSingleThreadScheduledExecutor(
            runnable -> {
              Thread thread = new Thread(runnable, "auth-housekeeping");
              thread.setDaemon(true);
              return thread;
            });
    scheduler = executor;
    executor.scheduleWithFixedDelay(
        this::scheduledTick, INITIAL_DELAY_SECONDS, TICK_SECONDS, TimeUnit.SECONDS);
  }

  /**
   * Stops the background thread cleanly when the Spring context closes. Idempotent; waits up to
   * {@link #SHUTDOWN_AWAIT_SECONDS} for an in-flight purge before interrupting it.
   */
  @PreDestroy
  public void shutdown() {
    started.set(false);
    ScheduledExecutorService executor = scheduler;
    scheduler = null;
    if (executor == null) {
      return;
    }
    executor.shutdown();
    try {
      if (!executor.awaitTermination(SHUTDOWN_AWAIT_SECONDS, TimeUnit.SECONDS)) {
        executor.shutdownNow();
      }
    } catch (InterruptedException e) {
      executor.shutdownNow();
      Thread.currentThread().interrupt();
    }
  }

  /** True while the background scheduler thread is active; package-visible for tests. */
  boolean isSchedulerActive() {
    ScheduledExecutorService executor = scheduler;
    return executor != null && !executor.isShutdown();
  }

  private void scheduledTick() {
    try {
      tick(clock.instant());
    } catch (RuntimeException e) {
      log.warn("Auth housekeeping tick failed ({})", e.getClass().getSimpleName());
    }
  }

  /**
   * One scheduler tick: reads the live configuration and runs {@link #runOnce(Instant)} when
   * enabled and the configured interval has elapsed since the previous run. Package-visible for
   * deterministic unit tests.
   */
  void tick(Instant now) {
    Objects.requireNonNull(now, "now");
    final Properties props;
    try {
      props = safeProps(serverPropsSupplier.get());
    } catch (RuntimeException e) {
      log.warn(
          "Auth housekeeping skipped: server properties unavailable ({})",
          e.getClass().getSimpleName());
      return;
    }
    if (!readEnabled(props)) {
      return;
    }
    int intervalMinutes = readIntervalMinutes(props);
    Instant previous = lastRun;
    if (previous != null && now.isBefore(previous.plus(Duration.ofMinutes(intervalMinutes)))) {
      return;
    }
    lastRun = now;
    runOnce(now);
  }

  /**
   * Runs every expired-row purge once as of {@code now}, isolating per-table failures. Never
   * throws for a collaborator failure; the returned summary carries the purge counts and the
   * number of failed targets for sanitized logging/tests.
   *
   * @param now purge cutoff and reference instant, never {@code null}
   * @return per-table purge summary, never {@code null}
   */
  public PurgeSummary runOnce(Instant now) {
    Objects.requireNonNull(now, "now");
    int tokensPurged = 0;
    int loginTxPurged = 0;
    int trustedDevicesPurged = 0;
    boolean ssoStatePruned = false;
    int failures = 0;

    IPSAuthSecurityDao securityDao = resolveAuthSecurityDao();
    if (securityDao == null) {
      failures++;
      log.warn(
          "Auth housekeeping: auth security DAO unavailable; skipping auth table purges");
    } else {
      PurgeAttempt tokens =
          purgeTarget("PSX_AUTH_TOKEN", () -> securityDao.purgeExpiredTokens(now));
      tokensPurged = tokens.count();
      failures += tokens.failed() ? 1 : 0;

      PurgeAttempt loginTx =
          purgeTarget("PSX_AUTH_LOGIN_TX", () -> securityDao.purgeExpiredLoginTx(now));
      loginTxPurged = loginTx.count();
      failures += loginTx.failed() ? 1 : 0;

      PurgeAttempt trustedDevices =
          purgeTarget(
              "PSX_MFA_TRUSTED_DEVICE", () -> securityDao.purgeExpiredTrustedDevices(now));
      trustedDevicesPurged = trustedDevices.count();
      failures += trustedDevices.failed() ? 1 : 0;
    }

    IPSSsoStateStore stateStore = resolveSsoStateStore();
    if (stateStore == null) {
      failures++;
      log.warn("Auth housekeeping: SSO state store unavailable; skipping SSO state prune");
    } else {
      try {
        stateStore.pruneExpired(now.toEpochMilli());
        ssoStatePruned = true;
      } catch (RuntimeException e) {
        failures++;
        log.warn(
            "Auth housekeeping purge failed for PSX_SSO_* ({})", e.getClass().getSimpleName());
      }
    }

    log.info(
        "Auth housekeeping purge complete: authTokens={} loginTx={} trustedDevices={}"
            + " ssoStatePruned={} failures={}",
        tokensPurged,
        loginTxPurged,
        trustedDevicesPurged,
        ssoStatePruned,
        failures);
    return new PurgeSummary(
        tokensPurged, loginTxPurged, trustedDevicesPurged, ssoStatePruned, failures);
  }

  private static PurgeAttempt purgeTarget(String target, IntSupplier action) {
    try {
      return new PurgeAttempt(Math.max(0, action.getAsInt()), false);
    } catch (RuntimeException e) {
      log.warn("Auth housekeeping purge failed for {} ({})", target, e.getClass().getSimpleName());
      return new PurgeAttempt(0, true);
    }
  }

  private IPSAuthSecurityDao resolveAuthSecurityDao() {
    IPSAuthSecurityDao injected = authSecurityDao;
    if (injected != null) {
      return injected;
    }
    try {
      return PSAuthServiceLocator.getAuthSecurityDao();
    } catch (RuntimeException e) {
      return null;
    }
  }

  private IPSSsoStateStore resolveSsoStateStore() {
    IPSSsoStateStore injected = ssoStateStore;
    if (injected != null) {
      return injected;
    }
    try {
      return PSAuthServiceLocator.getSsoStateStore();
    } catch (RuntimeException e) {
      return null;
    }
  }

  /** Parses {@code auth.housekeeping.enabled}; invalid values fall back to the default. */
  static boolean readEnabled(Properties props) {
    String raw = props == null ? null : StringUtils.trimToNull(props.getProperty(PROP_ENABLED));
    if (raw == null) {
      return DEFAULT_ENABLED;
    }
    if ("true".equalsIgnoreCase(raw)) {
      return true;
    }
    if ("false".equalsIgnoreCase(raw)) {
      return false;
    }
    log.warn("Invalid {} value; using default {}", PROP_ENABLED, DEFAULT_ENABLED);
    return DEFAULT_ENABLED;
  }

  /**
   * Parses {@code auth.housekeeping.intervalMinutes} and clamps it to {@link
   * #MIN_INTERVAL_MINUTES}..{@link #MAX_INTERVAL_MINUTES}; invalid values fall back to {@link
   * #DEFAULT_INTERVAL_MINUTES}.
   */
  static int readIntervalMinutes(Properties props) {
    String raw =
        props == null ? null : StringUtils.trimToNull(props.getProperty(PROP_INTERVAL_MINUTES));
    if (raw == null) {
      return DEFAULT_INTERVAL_MINUTES;
    }
    final int parsed;
    try {
      parsed = Integer.parseInt(raw);
    } catch (NumberFormatException e) {
      log.warn(
          "Invalid {} value; using default {}", PROP_INTERVAL_MINUTES, DEFAULT_INTERVAL_MINUTES);
      return DEFAULT_INTERVAL_MINUTES;
    }
    if (parsed < MIN_INTERVAL_MINUTES) {
      log.warn(
          "{}={} below minimum {}; clamping", PROP_INTERVAL_MINUTES, parsed, MIN_INTERVAL_MINUTES);
      return MIN_INTERVAL_MINUTES;
    }
    if (parsed > MAX_INTERVAL_MINUTES) {
      log.warn(
          "{}={} above maximum {}; clamping", PROP_INTERVAL_MINUTES, parsed, MAX_INTERVAL_MINUTES);
      return MAX_INTERVAL_MINUTES;
    }
    return parsed;
  }

  private static Properties defaultServerProperties() {
    Properties props = PSServer.getServerProps();
    return props != null ? props : new Properties();
  }

  private static Properties safeProps(Properties props) {
    return props != null ? props : new Properties();
  }

  /** Counts of expired rows removed per table plus isolated failure count (sanitized summary). */
  public record PurgeSummary(
      int authTokensPurged,
      int loginTxPurged,
      int trustedDevicesPurged,
      boolean ssoStatePruned,
      int failures) {}

  private record PurgeAttempt(int count, boolean failed) {}
}
