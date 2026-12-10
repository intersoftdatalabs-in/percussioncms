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
package com.percussion.services.contentmgr.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import jakarta.persistence.Convert;
import java.lang.reflect.Field;
import org.hibernate.type.NumericBooleanConverter;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Verifies {@link PSNodeDefinition} maps {@code HIDEFROMMENU} as an integer-backed boolean via
 * {@link NumericBooleanConverter} so strict SQL dialects such as PostgreSQL bind {@code 0}/{@code
 * 1} rather than {@code boolean} (#7667).
 */
@Tag("UnitTest")
class PSNodeDefinitionHideFromMenuMappingTest {

  @Test
  void hideFromMenuUsesNumericBooleanConverter() throws Exception {
    Field field = PSNodeDefinition.class.getDeclaredField("m_hideFromMenu");
    Convert convert = field.getAnnotation(Convert.class);
    assertNotNull(convert, "m_hideFromMenu must declare @Convert");
    assertEquals(NumericBooleanConverter.class, convert.converter());

    var converter = new NumericBooleanConverter();
    assertEquals(1, converter.convertToDatabaseColumn(Boolean.TRUE));
    assertEquals(0, converter.convertToDatabaseColumn(Boolean.FALSE));
    assertEquals(Boolean.TRUE, converter.convertToEntityAttribute(1));
    assertEquals(Boolean.FALSE, converter.convertToEntityAttribute(0));
  }
}
