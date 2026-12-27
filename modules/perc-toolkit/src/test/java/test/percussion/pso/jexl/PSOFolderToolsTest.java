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
package test.percussion.pso.jexl;

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.pso.jexl.PSOFolderTools;
import com.percussion.pso.utils.PSOItemFolderUtilities;
import com.percussion.services.assembly.IPSAssemblyItem;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * The former JMock expectations stubbed {@code IPSContentWs.findFolderPaths} / {@code
 * loadFolders}, but production now delegates both {@code getParentFolderPath} paths to the static
 * {@link PSOItemFolderUtilities} seam (backed by the {@code PSServerFolderProcessor} singleton).
 * These tests therefore mock that static seam hermetically and keep the original assertions (first
 * path / resolved folder path).
 */
@ExtendWith(MockitoExtension.class)
public class PSOFolderToolsTest {

  @Mock IPSContentWs contentWs;
  @Mock IPSGuidManager guidManager;
  @Mock IPSGuid guid;
  @Mock IPSAssemblyItem assemblyItem;
  @InjectMocks PSOFolderTools tools;

  @BeforeEach
  public void setUp() {
    tools = new PSOFolderTools();
    tools.setContentWs(contentWs);
    tools.setGuidManager(guidManager);
  }

  @Test
  public void shouldGetFirstParentFolderPathFromGuid() throws Exception {
    try (MockedStatic<PSOItemFolderUtilities> mocked = Mockito.mockStatic(PSOItemFolderUtilities.class)) {
      mocked
          .when(() -> PSOItemFolderUtilities.getFolderPathsForItem(guid))
          .thenReturn(List.of("a", "b", "c"));
      assertEquals("a", tools.getParentFolderPath(guid));
      mocked.verify(() -> PSOItemFolderUtilities.getFolderPathsForItem(guid));
    }
  }

  @Test
  public void shouldGetParentFolderPathFromAssemblyItem() throws Exception {
    Mockito.when(assemblyItem.getFolderId()).thenReturn(1);
    try (MockedStatic<PSOItemFolderUtilities> mocked = Mockito.mockStatic(PSOItemFolderUtilities.class)) {
      mocked.when(() -> PSOItemFolderUtilities.getFolderPath(1)).thenReturn("testPath");
      assertEquals("testPath", tools.getParentFolderPath(assemblyItem));
      mocked.verify(() -> PSOItemFolderUtilities.getFolderPath(1));
    }
  }
}
