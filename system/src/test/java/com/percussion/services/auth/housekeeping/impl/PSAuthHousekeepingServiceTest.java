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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Unit proof of the scheduled auth housekeeping service (#9842): all four purge methods run with
 * the same cutoff, a failure in one table is isolated and logged without aborting the remaining
 * purges, the configuration keys parse with safe bounds, the scheduler honors the live interval,
 * and the background thread shuts down cleanly.
 */
public class PSAuthHousekeepingServiceTest {

  private static final Instant NOW = Instant.parse("2027-01-01T12:00:00Z");

  private IPSAuthSecurityDao authDao;
  private IPSSsoStateStore ssoStateStore;
  private AtomicReference<Properties> propsRef;
  private PSAuthHousekeepingService service;

  @BeforeEach
  void setUp() {
    authDao = mock(IPSAuthSecurityDao.class);
    ssoStateStore = mock(IPSSsoStateStore.class);
    propsRef = new AtomicReference<>(new Properties());
    Supplier<Properties> propsSupplier = propsRef::get;
    service =
        new PSAuthHousekeepingService(propsSupplier, Clock.fixed(NOW, ZoneOffset.UTC));
    service.setAuthSecurityDao(authDao);
    service.setSsoStateStore(ssoStateStore);
  }

  @Test
  void runOnceInvokesAllFourPurgesWithTheSameCutoff() {
    when(authDao.purgeExpiredTokens(NOW)).thenReturn(3);
    when(authDao.purgeExpiredLoginTx(NOW)).thenReturn(5);
    when(authDao.purgeExpiredTrustedDevices(NOW)).thenReturn(2);

    PSAuthHousekeepingService.PurgeSummary summary = service.runOnce(NOW);

    assertEquals(3, summary.authTokensPurged());
    assertEquals(5, summary.loginTxPurged());
    assertEquals(2, summary.trustedDevicesPurged());
    assertTrue(summary.ssoStatePruned());
    assertEquals(0, summary.failures());
    verify(authDao).purgeExpiredTokens(NOW);
    verify(authDao).purgeExpiredLoginTx(NOW);
    verify(authDao).purgeExpiredTrustedDevices(NOW);
    verify(ssoStateStore).pruneExpired(NOW.toEpochMilli());
  }

  @ParameterizedTest
  @ValueSource(strings = {"tokens", "loginTx", "trustedDevices", "ssoState"})
  void failureInOneTableIsIsolatedFromRemainingPurges(String failingTarget) {
    when(authDao.purgeExpiredTokens(any())).thenReturn(3);
    when(authDao.purgeExpiredLoginTx(any())).thenReturn(5);
    when(authDao.purgeExpiredTrustedDevices(any())).thenReturn(2);
    switch (failingTarget) {
      case "tokens" ->
          when(authDao.purgeExpiredTokens(any())).thenThrow(new IllegalStateException("boom"));
      case "loginTx" ->
          when(authDao.purgeExpiredLoginTx(any())).thenThrow(new IllegalStateException("boom"));
      case "trustedDevices" ->
          when(authDao.purgeExpiredTrustedDevices(any()))
              .thenThrow(new IllegalStateException("boom"));
      default -> {
        org.mockito.Mockito.doThrow(new IllegalStateException("boom"))
            .when(ssoStateStore)
            .pruneExpired(anyLong());
      }
    }

    PSAuthHousekeepingService.PurgeSummary summary = service.runOnce(NOW);

    assertEquals(1, summary.failures(), "exactly one failed target: " + failingTarget);
    assertEquals("tokens".equals(failingTarget) ? 0 : 3, summary.authTokensPurged());
    assertEquals("loginTx".equals(failingTarget) ? 0 : 5, summary.loginTxPurged());
    assertEquals("trustedDevices".equals(failingTarget) ? 0 : 2, summary.trustedDevicesPurged());
    assertEquals(!"ssoState".equals(failingTarget), summary.ssoStatePruned());
    // Every target was still attempted, proving the failure did not abort the remaining purges.
    verify(authDao).purgeExpiredTokens(NOW);
    verify(authDao).purgeExpiredLoginTx(NOW);
    verify(authDao).purgeExpiredTrustedDevices(NOW);
    verify(ssoStateStore).pruneExpired(NOW.toEpochMilli());
  }

  @Test
  void configDefaultsAndBooleanParsing() {
    assertTrue(PSAuthHousekeepingService.readEnabled(null));
    assertTrue(PSAuthHousekeepingService.readEnabled(new Properties()));
    assertTrue(PSAuthHousekeepingService.readEnabled(props(PSAuthHousekeepingService.PROP_ENABLED, "true")));
    assertTrue(
        PSAuthHousekeepingService.readEnabled(
            props(PSAuthHousekeepingService.PROP_ENABLED, " TRUE ")));
    assertFalse(
        PSAuthHousekeepingService.readEnabled(
            props(PSAuthHousekeepingService.PROP_ENABLED, "false")));
    assertFalse(
        PSAuthHousekeepingService.readEnabled(
            props(PSAuthHousekeepingService.PROP_ENABLED, "FALSE")));
    // Unrecognized values fall back to the safe default (enabled) rather than silently skipping.
    assertTrue(
        PSAuthHousekeepingService.readEnabled(props(PSAuthHousekeepingService.PROP_ENABLED, " ")));
    assertTrue(
        PSAuthHousekeepingService.readEnabled(
            props(PSAuthHousekeepingService.PROP_ENABLED, "maybe")));
  }

  @Test
  void intervalBoundsAreClampedAndInvalidValuesFallBackToDefault() {
    assertEquals(60, PSAuthHousekeepingService.readIntervalMinutes(null));
    assertEquals(60, PSAuthHousekeepingService.readIntervalMinutes(new Properties()));
    assertEquals(60, interval(""));
    assertEquals(1, interval("1"));
    assertEquals(60, interval("60"));
    assertEquals(1440, interval("1440"));
    assertEquals(1, interval("0"));
    assertEquals(1, interval("-5"));
    assertEquals(1440, interval("1441"));
    assertEquals(1440, interval("99999"));
    assertEquals(60, interval("abc"));
    assertEquals(60, interval("60.5"));
  }

  @Test
  void tickHonorsDisabledFlagAndLiveInterval() {
    Properties props = new Properties();
    props.setProperty(PSAuthHousekeepingService.PROP_ENABLED, "false");
    props.setProperty(PSAuthHousekeepingService.PROP_INTERVAL_MINUTES, "60");
    propsRef.set(props);

    service.tick(NOW);
    verifyNoInteractions(authDao, ssoStateStore);

    // Enabling live (no restart) lets the next tick run the purge.
    props.setProperty(PSAuthHousekeepingService.PROP_ENABLED, "true");
    service.tick(NOW);
    verify(authDao, times(1)).purgeExpiredTokens(NOW);

    // Still inside the 60-minute window: skipped.
    service.tick(NOW.plus(Duration.ofMinutes(59)));
    verify(authDao, times(1)).purgeExpiredTokens(any());

    // Interval boundary reached: runs again.
    service.tick(NOW.plus(Duration.ofMinutes(60)));
    verify(authDao, times(2)).purgeExpiredTokens(any());

    // Interval change is read live on the next tick.
    props.setProperty(PSAuthHousekeepingService.PROP_INTERVAL_MINUTES, "1");
    service.tick(NOW.plus(Duration.ofMinutes(61)));
    verify(authDao, times(3)).purgeExpiredTokens(any());
    verify(ssoStateStore, times(3)).pruneExpired(anyLong());
  }

  @Test
  void tickSkipsWithoutThrowingWhenServerPropertiesUnavailable() {
    PSAuthHousekeepingService failingProps =
        new PSAuthHousekeepingService(
            () -> {
              throw new IllegalStateException("server not ready");
            },
            Clock.fixed(NOW, ZoneOffset.UTC));
    failingProps.setAuthSecurityDao(authDao);
    failingProps.setSsoStateStore(ssoStateStore);

    failingProps.tick(NOW);
    verifyNoInteractions(authDao, ssoStateStore);
  }

  @Test
  void schedulerStartsOnceAndShutsDownCleanly() {
    PSAuthHousekeepingService schedulerService =
        new PSAuthHousekeepingService(propsRef::get, Clock.fixed(NOW, ZoneOffset.UTC));
    schedulerService.setAuthSecurityDao(authDao);
    schedulerService.setSsoStateStore(ssoStateStore);

    assertFalse(schedulerService.isSchedulerActive());
    schedulerService.start();
    assertTrue(schedulerService.isSchedulerActive());
    // Second start is a no-op and does not replace the live executor.
    schedulerService.start();
    assertTrue(schedulerService.isSchedulerActive());
    // First tick is scheduled after the initial delay, so a short-lived context never purges.
    verifyNoInteractions(authDao, ssoStateStore);

    schedulerService.shutdown();
    assertFalse(schedulerService.isSchedulerActive());
    // Shutdown is idempotent.
    schedulerService.shutdown();
    assertFalse(schedulerService.isSchedulerActive());
  }

  private int interval(String value) {
    return PSAuthHousekeepingService.readIntervalMinutes(
        props(PSAuthHousekeepingService.PROP_INTERVAL_MINUTES, value));
  }

  private static Properties props(String key, String value) {
    Properties props = new Properties();
    props.setProperty(key, value);
    return props;
  }
}
