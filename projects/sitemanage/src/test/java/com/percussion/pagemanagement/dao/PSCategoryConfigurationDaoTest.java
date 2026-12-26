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

package com.percussion.pagemanagement.dao;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.percussion.pagemanagement.dao.impl.PSCategoryConfigurationDao;
import com.percussion.pagemanagement.data.PSCategoryConfiguration;
import com.percussion.share.dao.PSFileDataRepository;
import com.percussion.share.dao.PSXmlFileDataRepository;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSCategoryConfigurationDao#update(Set)}. Restored (#9201): the
 * previous version of this file was a disabled placeholder. {@code update} is protected, so
 * this test calls it through a same-package subclass seam (no reflection).
 */
class PSCategoryConfigurationDaoTest {

  /** Test seam exposing the protected {@code update} contract of the DAO. */
  private static final class TestableDao extends PSCategoryConfigurationDao {
    PSCategoryConfiguration doUpdate(Set<PSFileDataRepository.PSFileEntry> files)
        throws IOException, PSXmlFileDataRepository.PSXmlFileDataRepositoryException {
      return update(files);
    }

    String repositoryDirectory() {
      return getRepositoryDirectory();
    }
  }

  @Test
  void emptyFileSetYieldsDefaultConfiguration() throws Exception {
    var config = new TestableDao().doUpdate(Set.of());
    assertNotNull(config);
    assertNull(config.getTree());
  }

  @Test
  void singleXmlFileIsUnmarshalled(@TempDir Path dir) throws Exception {
    var file = dir.resolve("Categories.xml");
    Files.writeString(
        file, "<CategoryConfig><tree url=\"/Sites/TestSite\"/></CategoryConfig>");
    var entry = new PSFileDataRepository.PSFileEntry("categories", file.toString(), null);

    var config = new TestableDao().doUpdate(Set.of(entry));
    assertNotNull(config);
    assertNotNull(config.getTree());
    assertEquals("/Sites/TestSite", config.getTree().getUrl());
  }

  @Test
  void repositoryDirectoryCanBeConfigured(@TempDir Path dir) {
    var dao = new TestableDao();
    dao.setRepositoryDirectory(dir.toString());
    assertEquals(dir.toString(), dao.repositoryDirectory());
  }
}
