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

package com.percussion.services.assembly.jexl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.memory.IPSCacheAccess;
import com.percussion.services.memory.PSCacheAccessLocator;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic unit tests for {@link PSCacheUtils}. The cache accessor is mocked so the tests do not
 * depend on a Spring bean context.
 */
public class PSCacheUtilsTest {

  private IPSCacheAccess cacheAccess;
  private MockedStatic<PSCacheAccessLocator> cacheAccessLocator;
  private PSCacheUtils cacheUtils;

  @BeforeEach
  void setUp() {
    cacheAccess = mock(IPSCacheAccess.class);
    cacheAccessLocator = mockStatic(PSCacheAccessLocator.class);
    cacheAccessLocator.when(PSCacheAccessLocator::getCacheAccess).thenReturn(cacheAccess);
    cacheUtils = new PSCacheUtils();
  }

  @AfterEach
  void tearDown() {
    cacheAccessLocator.close();
  }

  @Test
  public void testCacheNames() {
    assertEquals("sys_VelocityPreviewCache", PSCacheUtils.getVelocityPrevCache());
    assertEquals("sys_VelocityPublishCache", PSCacheUtils.getVelocityPubCache());
  }

  @Test
  public void testGet() {
    String region = PSCacheUtils.getVelocityPrevCache();
    when(cacheAccess.get("testPrev", region)).thenReturn(Optional.of("I am testing prev!"));

    Object value = cacheUtils.get("testPrev", region);
    assertEquals(Optional.of("I am testing prev!"), value);
    verify(cacheAccess).get("testPrev", region);

    String pubRegion = PSCacheUtils.getVelocityPubCache();
    when(cacheAccess.get("missing", pubRegion)).thenReturn(Optional.empty());
    assertEquals(Optional.empty(), cacheUtils.get("missing", pubRegion));
    verify(cacheAccess).get("missing", pubRegion);
  }

  @Test
  public void testPut() {
    String prevRegion = PSCacheUtils.getVelocityPrevCache();
    cacheUtils.put("testPrev", "I am testing prev!", prevRegion);
    verify(cacheAccess).save("testPrev", "I am testing prev!", prevRegion);

    String pubRegion = PSCacheUtils.getVelocityPubCache();
    cacheUtils.put("testPub", "I am testing pub!", pubRegion);
    verify(cacheAccess).save("testPub", "I am testing pub!", pubRegion);
  }

  @Test
  public void testPutNonSerializableValueIsIgnored() {
    cacheUtils.put("key", new Object(), PSCacheUtils.getVelocityPrevCache());
    verify(cacheAccess, never()).save(any(), any(), anyString());
  }

  @Test
  public void testFlushRegion() {
    String prevRegion = PSCacheUtils.getVelocityPrevCache();
    String pubRegion = PSCacheUtils.getVelocityPubCache();

    cacheUtils.flush(prevRegion);
    cacheUtils.flush(pubRegion);

    verify(cacheAccess).clear(prevRegion);
    verify(cacheAccess).clear(pubRegion);
  }

  @Test
  public void testFlushKey() {
    String prevRegion = PSCacheUtils.getVelocityPrevCache();
    cacheUtils.flush("testPrev", prevRegion);
    verify(cacheAccess).evict("testPrev", prevRegion);

    String pubRegion = PSCacheUtils.getVelocityPubCache();
    cacheUtils.flush("testPub", pubRegion);
    verify(cacheAccess).evict("testPub", pubRegion);
  }

  @Test
  public void testSetTimeToLiveDelegates() {
    String prevRegion = PSCacheUtils.getVelocityPrevCache();
    cacheUtils.setTimeToLive("key", prevRegion, 30);
    verify(cacheAccess).setTimeToLive("key", prevRegion, 30);
  }

  @Test
  public void testSetTimeToIdleDelegates() {
    String pubRegion = PSCacheUtils.getVelocityPubCache();
    cacheUtils.setTimeToIdle("key", pubRegion, 15);
    verify(cacheAccess).setTimeToIdle("key", pubRegion, 15);
  }

  @Test
  public void testGetReturnsNullWhenCacheReturnsNull() {
    // Defensive: a misbehaving cache accessor returning null must pass through unchanged.
    String region = PSCacheUtils.getVelocityPrevCache();
    when(cacheAccess.get("testPrev", region)).thenReturn(null);
    assertNull(cacheUtils.get("testPrev", region));
  }
}
