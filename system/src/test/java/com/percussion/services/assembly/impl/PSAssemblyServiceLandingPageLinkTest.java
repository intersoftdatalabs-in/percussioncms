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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.services.assembly.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.withSettings;

import com.percussion.services.assembly.IPSAssemblyItem;
import com.percussion.services.assembly.IPSAssemblyResult;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.contentmgr.IPSNode;
import com.percussion.utils.guid.IPSGuid;
import java.lang.reflect.Method;
import javax.jcr.Node;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Answers;

/** Regression tests for landing-page link dispatch through IPSAssemblyService (#8338). */
@Tag("UnitTest")
@DisplayName("PSAssemblyService landing-page link override")
class PSAssemblyServiceLandingPageLinkTest {

  @Test
  @DisplayName("PSAssemblyService overrides the typed IPSAssemblyService landing-page link method")
  void overridesInterfaceLandingPageLinkSignature() throws Exception {
    Method method =
        PSAssemblyService.class.getMethod(
            "getLandingPageLink", IPSAssemblyResult.class, IPSNode.class, IPSGuid.class);

    assertEquals(PSAssemblyService.class, method.getDeclaringClass());
    assertFalse(method.isDefault());
  }

  @Test
  @DisplayName("interface call dispatches to the service landing-page link implementation")
  void interfaceCallDelegatesToImplementation() throws Exception {
    PSAssemblyService service =
        mock(PSAssemblyService.class, withSettings().defaultAnswer(Answers.CALLS_REAL_METHODS));
    doReturn("landing-page.html")
        .when(service)
        .getLandingPageLink(any(IPSAssemblyItem.class), any(Node.class), any(IPSGuid.class));

    IPSAssemblyService asInterface = service;
    String link =
        asInterface.getLandingPageLink(
            mock(IPSAssemblyResult.class), mock(IPSNode.class), mock(IPSGuid.class));

    assertEquals("landing-page.html", link);
  }
}
