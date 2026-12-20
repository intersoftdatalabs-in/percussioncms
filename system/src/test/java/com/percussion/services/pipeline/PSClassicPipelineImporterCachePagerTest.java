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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSBackEndColumn;
import com.percussion.design.objectstore.PSBackEndTable;
import com.percussion.design.objectstore.PSDataSelector;
import com.percussion.design.objectstore.PSDataSet;
import com.percussion.design.objectstore.PSQueryPipe;
import com.percussion.design.objectstore.PSResourceCacheSettings;
import com.percussion.design.objectstore.PSResultPager;
import com.percussion.design.objectstore.PSSortedColumn;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSUserContext;
import com.percussion.services.pipeline.model.CacheStageIr;
import com.percussion.services.pipeline.model.PagerSortIr;
import com.percussion.services.pipeline.model.PagerStageIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.util.PSCollection;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("Classic pipeline cache + pager sort import and JSON codec")
class PSClassicPipelineImporterCachePagerTest {

  private static final String CLASSIC_XML =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <PSXApplication id="0" enabled="no" hidden="no" startPriority="0" version="2.0">
        <name>cache_pager_app</name>
        <requestRoot>cache_pager_app</requestRoot>
        <PSXDataSet id="1">
          <name>items</name>
          <PSXQueryPipe id="2">
            <name>qpipe</name>
            <PSXDataSelector id="3" method="whereClause" unique="no">
              <WhereClauses/>
              <Sorting>
                <PSXSortedColumn id="4" isAscending="no">
                  <PSXBackEndColumn id="5">
                    <tableAlias>ITEMS</tableAlias>
                    <column>NAME</column>
                  </PSXBackEndColumn>
                </PSXSortedColumn>
              </Sorting>
              <nativeStatement/>
              <Caching enabled="no"/>
            </PSXDataSelector>
            <PSXResourceCacheSettings id="6" enabled="yes">
              <Keys>
                <Key>
                  <PSXUserContext id="7">
                    <name>User/Name</name>
                  </PSXUserContext>
                </Key>
              </Keys>
              <Dependencies>
                <Dependency>otherApp/otherRes</Dependency>
              </Dependencies>
            </PSXResourceCacheSettings>
          </PSXQueryPipe>
          <PSXResultPager id="8">
            <maxRowsPerPage>25</maxRowsPerPage>
            <maxPages>10</maxPages>
            <maxPageLinks>5</maxPageLinks>
          </PSXResultPager>
        </PSXDataSet>
      </PSXApplication>
      """;

  @Test
  @DisplayName("import maps cache settings and pager sort, and round-trips through JSON")
  void importClassic_mapsCacheAndPagerSort_andRoundTripsJson() throws Exception {
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(CLASSIC_XML.getBytes(StandardCharsets.UTF_8)));

    PipelineResourceIr res = doc.findResource("items");
    assertNotNull(res);
    assertTrue(res.presentStageInventory().contains("pager"));
    assertTrue(res.presentStageInventory().contains("cache"));

    PagerStageIr pager = res.getStages().getPager();
    assertTrue(pager.isPresent());
    assertEquals(25, pager.getMaxRowsPerPage());
    assertEquals(10, pager.getMaxPages());
    assertEquals(5, pager.getMaxPageLinks());
    assertEquals(1, pager.getSort().size());
    assertEquals("ITEMS.NAME", pager.getSort().get(0).getColumn());
    assertFalse(pager.getSort().get(0).isAscending());

    CacheStageIr cache = res.getStages().getCache();
    assertTrue(cache.isPresent());
    assertTrue(cache.isEnabled());
    assertEquals(List.of("PSXUserContext/User/Name"), cache.getAdditionalKeys());
    assertEquals(List.of("otherApp/otherRes"), cache.getDependencies());

    String json = PSPipelineIrJsonCodec.toJson(doc);
    PipelineIrDocument decoded = PSPipelineIrJsonCodec.fromJson(json);
    assertEquals(doc, decoded);
  }

  private static final String MULTI_SORT_CACHE_XML =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <PSXApplication id="0" enabled="no" hidden="no" startPriority="0" version="2.0">
        <name>multi_sort_app</name>
        <requestRoot>multi_sort_app</requestRoot>
        <PSXDataSet id="1">
          <name>items</name>
          <PSXQueryPipe id="2">
            <name>qpipe</name>
            <PSXDataSelector id="3" method="whereClause" unique="no">
              <WhereClauses/>
              <Sorting>
                <PSXSortedColumn id="4" isAscending="yes">
                  <PSXBackEndColumn id="5">
                    <tableAlias>ITEMS</tableAlias>
                    <column>NAME</column>
                  </PSXBackEndColumn>
                </PSXSortedColumn>
                <PSXSortedColumn id="9" isAscending="no">
                  <PSXBackEndColumn id="10">
                    <tableAlias>ITEMS</tableAlias>
                    <column>ID</column>
                  </PSXBackEndColumn>
                </PSXSortedColumn>
              </Sorting>
              <nativeStatement/>
              <Caching enabled="no"/>
            </PSXDataSelector>
            <PSXResourceCacheSettings id="6" enabled="yes">
              <Keys>
                <Key>
                  <PSXUserContext id="7">
                    <name>User/Name</name>
                  </PSXUserContext>
                </Key>
                <Key>
                  <PSXUserContext id="11">
                    <name>User/Id</name>
                  </PSXUserContext>
                </Key>
              </Keys>
              <Dependencies>
                <Dependency>otherApp/otherRes</Dependency>
                <Dependency>secondApp/secondRes</Dependency>
              </Dependencies>
            </PSXResourceCacheSettings>
          </PSXQueryPipe>
          <PSXResultPager id="8">
            <maxRowsPerPage>25</maxRowsPerPage>
            <maxPages>10</maxPages>
            <maxPageLinks>5</maxPageLinks>
          </PSXResultPager>
        </PSXDataSet>
      </PSXApplication>
      """;

  @Test
  @DisplayName("multiple sorts and cache entries keep order and direction")
  void importClassic_multipleSortsAndCacheEntries_preserveOrder() throws Exception {
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(MULTI_SORT_CACHE_XML.getBytes(StandardCharsets.UTF_8)));

    PipelineResourceIr res = doc.findResource("items");
    assertNotNull(res);

    PagerStageIr pager = res.getStages().getPager();
    assertEquals(2, pager.getSort().size());
    assertEquals("ITEMS.NAME", pager.getSort().get(0).getColumn());
    assertTrue(pager.getSort().get(0).isAscending());
    assertEquals("ITEMS.ID", pager.getSort().get(1).getColumn());
    assertFalse(pager.getSort().get(1).isAscending());

    CacheStageIr cache = res.getStages().getCache();
    assertEquals(
        List.of("PSXUserContext/User/Name", "PSXUserContext/User/Id"),
        cache.getAdditionalKeys());
    assertEquals(List.of("otherApp/otherRes", "secondApp/secondRes"), cache.getDependencies());
  }

  private static final String NO_PAGER_NO_CACHE_XML =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <PSXApplication id="0" enabled="no" hidden="no" startPriority="0" version="2.0">
        <name>no_pager_app</name>
        <requestRoot>no_pager_app</requestRoot>
        <PSXDataSet id="1">
          <name>items</name>
          <PSXQueryPipe id="2">
            <name>qpipe</name>
            <PSXDataSelector id="3" method="whereClause" unique="no">
              <WhereClauses/>
              <Sorting>
                <PSXSortedColumn id="4" isAscending="yes">
                  <PSXBackEndColumn id="5">
                    <tableAlias>ITEMS</tableAlias>
                    <column>NAME</column>
                  </PSXBackEndColumn>
                </PSXSortedColumn>
              </Sorting>
              <nativeStatement/>
              <Caching enabled="no"/>
            </PSXDataSelector>
          </PSXQueryPipe>
        </PSXDataSet>
      </PSXApplication>
      """;

  @Test
  @DisplayName("absent pager stays absent and default cache settings stay disabled/empty while sorts map")
  void importClassic_absentPagerAndCache_sortsStillMapped() throws Exception {
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(NO_PAGER_NO_CACHE_XML.getBytes(StandardCharsets.UTF_8)));

    PipelineResourceIr res = doc.findResource("items");
    assertNotNull(res);

    PagerStageIr pager = res.getStages().getPager();
    assertFalse(pager.isPresent());
    assertEquals(0, pager.getMaxRowsPerPage());
    assertEquals(1, pager.getSort().size());
    assertEquals("ITEMS.NAME", pager.getSort().get(0).getColumn());
    assertTrue(pager.getSort().get(0).isAscending());

    // The classic parser supplies default (disabled, empty) cache settings when the
    // <PSXResourceCacheSettings> element is absent, so the stage is present-but-disabled.
    CacheStageIr cache = res.getStages().getCache();
    assertTrue(cache.isPresent());
    assertFalse(cache.isEnabled());
    assertTrue(cache.getAdditionalKeys().isEmpty());
    assertTrue(cache.getDependencies().isEmpty());
  }

  private static final String NO_SORT_DISABLED_CACHE_XML =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <PSXApplication id="0" enabled="no" hidden="no" startPriority="0" version="2.0">
        <name>no_sort_app</name>
        <requestRoot>no_sort_app</requestRoot>
        <PSXDataSet id="1">
          <name>items</name>
          <PSXQueryPipe id="2">
            <name>qpipe</name>
            <PSXDataSelector id="3" method="whereClause" unique="no">
              <WhereClauses/>
              <nativeStatement/>
              <Caching enabled="no"/>
            </PSXDataSelector>
            <PSXResourceCacheSettings id="6" enabled="no">
              <Keys/>
              <Dependencies/>
            </PSXResourceCacheSettings>
          </PSXQueryPipe>
          <PSXResultPager id="8">
            <maxRowsPerPage>10</maxRowsPerPage>
            <maxPages>3</maxPages>
            <maxPageLinks>2</maxPageLinks>
          </PSXResultPager>
        </PSXDataSet>
      </PSXApplication>
      """;

  @Test
  @DisplayName("no sorting and disabled cache map to empty lists")
  void importClassic_noSortsAndDisabledCache_emptyLists() throws Exception {
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(
                NO_SORT_DISABLED_CACHE_XML.getBytes(StandardCharsets.UTF_8)));

    PipelineResourceIr res = doc.findResource("items");
    assertNotNull(res);

    PagerStageIr pager = res.getStages().getPager();
    assertTrue(pager.isPresent());
    assertEquals(10, pager.getMaxRowsPerPage());
    assertTrue(pager.getSort().isEmpty());

    CacheStageIr cache = res.getStages().getCache();
    assertTrue(cache.isPresent());
    assertFalse(cache.isEnabled());
    assertTrue(cache.getAdditionalKeys().isEmpty());
    assertTrue(cache.getDependencies().isEmpty());
  }
}
