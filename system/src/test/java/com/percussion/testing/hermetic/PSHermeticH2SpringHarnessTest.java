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
package com.percussion.testing.hermetic;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.system.data.PSSharedProperty;
import jakarta.persistence.EntityManagerFactory;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

/**
 * Boot-proof tests for the hermetic H2/Spring integration harness (#9507 pilot): the context
 * starts in the standalone {@code perc-system} build, the seeded schema/fixtures are present, the
 * Hibernate metamodel maps the pilot entity, and the product H2 keyword setting is active so the
 * {@code VALUE} column works.
 */
public class PSHermeticH2SpringHarnessTest extends PSHermeticH2SpringTestSupport {

  @Test
  public void harnessBootsWithSeededH2SchemaAndFixtures() throws Exception {
    DataSource dataSource = bean(DataSource.class);
    assertNotNull(dataSource, "hermetic DataSource bean must exist");

    try (Connection connection = dataSource.getConnection();
        Statement statement = connection.createStatement();
        ResultSet rs =
            statement.executeQuery(
                "SELECT NAME, VALUE FROM PSX_SHARED_PROPERTIES WHERE ID = 1")) {
      assertTrue(rs.next(), "fastforward-fixtures.sql must seed shared property id 1");
      assertEquals("fastforward.pilot.seed", rs.getString("NAME"));
      assertEquals("fastforward-seed", rs.getString("VALUE"));
    }
  }

  @Test
  public void harnessEntityManagerMapsPilotEntity() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    assertNotNull(emf, "hermetic EntityManagerFactory bean must exist");
    assertNotNull(
        emf.getMetamodel().entity(PSSharedProperty.class),
        "PSSharedProperty must be mapped by the hermetic persistence unit");
  }
}
