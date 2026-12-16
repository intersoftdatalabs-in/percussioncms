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
package com.percussion.services.utils.jexl;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.extension.IPSJexlExpression;
import com.percussion.extension.IPSExtensionManager;
import com.percussion.extension.PSExtensionRef;
import com.percussion.server.PSServer;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/** Regression tests for JEXL function lookup argument order (#8338). */
@Tag("UnitTest")
@DisplayName("PSServiceJexlEvaluatorBase context lookup")
class PSServiceJexlEvaluatorBaseContextTest {

  private PSServiceJexlEvaluatorBase evaluator;

  @BeforeEach
  void setUp() {
    evaluator = new PSServiceJexlEvaluatorBase(false);
    evaluator.clearCache();
  }

  @AfterEach
  void tearDown() {
    evaluator.clearCache();
  }

  @Test
  @DisplayName("system and user context load JEXL extensions by context, not extension name")
  void loadsJexlExtensionsByContext() throws Exception {
    IPSExtensionManager extMgr = mock(IPSExtensionManager.class);
    PSExtensionRef systemRef = mock(PSExtensionRef.class);
    PSExtensionRef userRef = mock(PSExtensionRef.class);
    IPSJexlExpression asmHelper = mock(IPSJexlExpression.class);
    IPSJexlExpression userTool = mock(IPSJexlExpression.class);

    when(systemRef.getExtensionName()).thenReturn("asmhelper");
    when(userRef.getExtensionName()).thenReturn("myUserTool");
    when(extMgr.getExtensionNames(
            null,
            PSServiceJexlEvaluatorBase.SYS_CONTEXT,
            PSServiceJexlEvaluatorBase.IPSJEXL_EXPRESSION,
            null))
        .thenReturn(List.of(systemRef).iterator());
    when(extMgr.getExtensionNames(
            null,
            PSServiceJexlEvaluatorBase.USER_CONTEXT,
            PSServiceJexlEvaluatorBase.IPSJEXL_EXPRESSION,
            null))
        .thenReturn(List.of(userRef).iterator());
    when(extMgr.prepareExtension(systemRef, null)).thenReturn(asmHelper);
    when(extMgr.prepareExtension(userRef, null)).thenReturn(userTool);

    try (MockedStatic<PSServer> server = mockStatic(PSServer.class)) {
      server.when(() -> PSServer.getExtensionManager(null)).thenReturn(extMgr);

      Map<String, Object> systemFunctions =
          evaluator.getJexlFunctions(PSServiceJexlEvaluatorBase.SYS_CONTEXT);
      Map<String, Object> userFunctions =
          evaluator.getJexlFunctions(PSServiceJexlEvaluatorBase.USER_CONTEXT);

      assertSame(asmHelper, systemFunctions.get("asmhelper"));
      assertSame(userTool, userFunctions.get("myUserTool"));
      verify(extMgr)
          .getExtensionNames(
              null,
              PSServiceJexlEvaluatorBase.SYS_CONTEXT,
              PSServiceJexlEvaluatorBase.IPSJEXL_EXPRESSION,
              null);
      verify(extMgr)
          .getExtensionNames(
              null,
              PSServiceJexlEvaluatorBase.USER_CONTEXT,
              PSServiceJexlEvaluatorBase.IPSJEXL_EXPRESSION,
              null);
    }
  }
}
