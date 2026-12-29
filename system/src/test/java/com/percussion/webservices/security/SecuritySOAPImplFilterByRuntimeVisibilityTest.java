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
package com.percussion.webservices.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.faults.PSInvalidSessionFault;
import com.percussion.webservices.securityservices.ContractViolationFaultMessage;
import com.percussion.webservices.securityservices.FilterByRuntimeVisibilityRequest;
import com.percussion.webservices.securityservices.FilterByRuntimeVisibilityResponse;
import com.percussion.webservices.securityservices.InvalidSessionFaultMessage;
import java.rmi.RemoteException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic mock-based coverage for {@link SecuritySOAPImpl#filterByRuntimeVisibility}, replacing
 * the legacy live-SOAP {@code FIXME_test6SecuritySOAPFilterByRuntimeVisibility} test from
 * {@code system/webservices/test/.../SecurityTestCase.java} (that tree is not compiled by Maven
 * and its {@code *TestCase} classes are outside the Surefire {@code *Test.java} includes).
 */
@Tag("UnitTest")
public class SecuritySOAPImplFilterByRuntimeVisibilityTest {

  private static final long SITE_301 = new PSDesignGuid(PSTypeEnum.SITE, 301).getValue();
  private static final long SITE_303 = new PSDesignGuid(PSTypeEnum.SITE, 303).getValue();
  private static final long CONTENT_LIST_310 =
      new PSDesignGuid(PSTypeEnum.CONTENT_LIST, 310).getValue();

  private static SecuritySOAPImpl authenticatedImpl() {
    return new SecuritySOAPImpl() {
      @Override
      protected String authenticate() {
        return "test-session";
      }
    };
  }

  private static FilterByRuntimeVisibilityRequest requestFor(Long... ids) {
    FilterByRuntimeVisibilityRequest request = new FilterByRuntimeVisibilityRequest();
    request.getId().addAll(List.of(ids));
    return request;
  }

  @Test
  public void validIdsPreserveDesignTypesAndReturnFilteredSubset() throws Exception {
    IPSSecurityWs service = mock(IPSSecurityWs.class);
    Set<Long> runtimeVisible = Set.of(SITE_303, CONTENT_LIST_310);
    List<IPSGuid> submitted = new ArrayList<>();
    when(service.filterByRuntimeVisibility(anyList()))
        .thenAnswer(
            invocation -> {
              List<IPSGuid> supplied = invocation.getArgument(0);
              submitted.addAll(supplied);
              return supplied.stream()
                  .filter(g -> runtimeVisible.contains(new PSDesignGuid(g).getValue()))
                  .toList();
            });

    try (MockedStatic<PSSecurityWsLocator> locator = mockStatic(PSSecurityWsLocator.class)) {
      locator.when(PSSecurityWsLocator::getSecurityWebservice).thenReturn(service);

      FilterByRuntimeVisibilityResponse response =
          authenticatedImpl()
              .filterByRuntimeVisibility(requestFor(SITE_301, SITE_303, CONTENT_LIST_310));

      assertEquals(
          List.of(SITE_301, SITE_303, CONTENT_LIST_310),
          submitted.stream().map(g -> new PSDesignGuid(g).getValue()).toList(),
          "all request ids should reach the security service as full GUID values");
      assertEquals(
          PSTypeEnum.SITE.getOrdinal(),
          submitted.get(0).getType(),
          "SITE ids must keep their embedded type instead of being coerced to NODEDEF");
      assertEquals(
          PSTypeEnum.CONTENT_LIST.getOrdinal(),
          submitted.get(2).getType(),
          "CONTENT_LIST ids must keep their embedded type");
      assertEquals(List.of(SITE_303, CONTENT_LIST_310), response.getIds().getId());
    }
  }

  @Test
  public void emptyRequestReturnsEmptyIdsWithoutCallingService() throws Exception {
    IPSSecurityWs service = mock(IPSSecurityWs.class);

    try (MockedStatic<PSSecurityWsLocator> locator = mockStatic(PSSecurityWsLocator.class)) {
      locator.when(PSSecurityWsLocator::getSecurityWebservice).thenReturn(service);

      FilterByRuntimeVisibilityResponse response =
          authenticatedImpl().filterByRuntimeVisibility(new FilterByRuntimeVisibilityRequest());

      assertTrue(response.getIds().getId().isEmpty());
      verifyNoInteractions(service);
    }
  }

  @Test
  public void nullRequestReturnsEmptyIdsWithoutCallingService() throws Exception {
    IPSSecurityWs service = mock(IPSSecurityWs.class);

    try (MockedStatic<PSSecurityWsLocator> locator = mockStatic(PSSecurityWsLocator.class)) {
      locator.when(PSSecurityWsLocator::getSecurityWebservice).thenReturn(service);

      FilterByRuntimeVisibilityResponse response =
          authenticatedImpl().filterByRuntimeVisibility(null);

      assertTrue(response.getIds().getId().isEmpty());
      verifyNoInteractions(service);
    }
  }

  @Test
  public void missingSessionHeaderYieldsInvalidSessionFaultMessage() {
    InvalidSessionFaultMessage message =
        assertThrows(
            InvalidSessionFaultMessage.class,
            () ->
                new SecuritySOAPImpl()
                    .filterByRuntimeVisibility(requestFor(SITE_301)));

    assertTrue(message.getMessage().contains("Missing"));
  }

  @Test
  public void rejectedSessionYieldsInvalidSessionFaultMessage() {
    SecuritySOAPImpl impl =
        new SecuritySOAPImpl() {
          @Override
          protected String authenticate() throws PSInvalidSessionFault {
            throw new PSInvalidSessionFault("invalid session");
          }
        };

    InvalidSessionFaultMessage message =
        assertThrows(
            InvalidSessionFaultMessage.class,
            () -> impl.filterByRuntimeVisibility(requestFor(SITE_301)));

    assertTrue(message.getMessage().contains("invalid session"));
  }

  @Test
  public void idWithoutEmbeddedTypeYieldsContractViolationFaultMessage() {
    IPSSecurityWs service = mock(IPSSecurityWs.class);

    try (MockedStatic<PSSecurityWsLocator> locator = mockStatic(PSSecurityWsLocator.class)) {
      locator.when(PSSecurityWsLocator::getSecurityWebservice).thenReturn(service);

      ContractViolationFaultMessage message =
          assertThrows(
              ContractViolationFaultMessage.class,
              () -> authenticatedImpl().filterByRuntimeVisibility(requestFor(301L)));

      assertTrue(message.getMessage().contains("filterByRuntimeVisibility"));
      verifyNoInteractions(service);
    }
  }

  @Test
  public void nonDesignIdRejectedByServiceYieldsContractViolationFaultMessage() throws Exception {
    IPSSecurityWs service = mock(IPSSecurityWs.class);
    long legacyId = new PSLegacyGuid(335, 1).longValue();
    when(service.filterByRuntimeVisibility(anyList()))
        .thenThrow(new IllegalArgumentException("id does not represent a design object"));

    try (MockedStatic<PSSecurityWsLocator> locator = mockStatic(PSSecurityWsLocator.class)) {
      locator.when(PSSecurityWsLocator::getSecurityWebservice).thenReturn(service);

      ContractViolationFaultMessage message =
          assertThrows(
              ContractViolationFaultMessage.class,
              () -> authenticatedImpl().filterByRuntimeVisibility(requestFor(legacyId)));

      assertTrue(message.getMessage().contains("filterByRuntimeVisibility"));
      assertTrue(message.getMessage().contains("id does not represent a design object"));
    }
  }

  @Test
  public void unexpectedServiceFailureIsWrappedAsRuntimeException() throws Exception {
    IPSSecurityWs service = mock(IPSSecurityWs.class);
    when(service.filterByRuntimeVisibility(anyList()))
        .thenThrow(new IllegalStateException("service failure"));

    try (MockedStatic<PSSecurityWsLocator> locator = mockStatic(PSSecurityWsLocator.class)) {
      locator.when(PSSecurityWsLocator::getSecurityWebservice).thenReturn(service);

      RuntimeException exception =
          assertThrows(
              RuntimeException.class,
              () -> authenticatedImpl().filterByRuntimeVisibility(requestFor(SITE_301)));

      assertInstanceOf(RemoteException.class, exception.getCause());
    }
  }
}
