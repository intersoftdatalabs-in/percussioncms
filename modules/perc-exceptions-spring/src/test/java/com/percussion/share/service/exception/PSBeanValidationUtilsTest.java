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

package com.percussion.share.service.exception;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.validation.PSValidationErrors;
import net.sf.oval.constraint.NotBlank;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Regression coverage (#9282): {@link PSBeanValidationUtils#getValidationErrorsOrFailIfInvalid}
 * must propagate the populated {@link PSBeanValidationException} from {@code throwIfInvalid()},
 * not wrap it in a cause-only instance that discards the binding result. A cause-only wrapper
 * also made {@code getValidationErrors()} throw NullPointerException.
 */
public class PSBeanValidationUtilsTest {

  /** Nested entry bean with one enforced field constraint (mirrors DTO validate() usage). */
  public static class Widget {
    @NotBlank @net.sf.oval.constraint.NotNull private String name;

    public String getName() {
      return name;
    }

    public void setName(String name) {
      this.name = name;
    }
  }

  /** Root bean that cascades validation into nested entries via {@code @AssertValid}. */
  public static class Basket {
    @net.sf.oval.constraint.AssertValid
    private java.util.List<Widget> widgets = new java.util.ArrayList<>();

    public java.util.List<Widget> getWidgets() {
      return widgets;
    }

    public void setWidgets(java.util.List<Widget> widgets) {
      this.widgets = widgets;
    }
  }

  @Test
  @DisplayName("invalid bean throws populated PSBeanValidationException carrying its errors")
  void failIfInvalidPreservesBindingResult() {
    Basket basket = new Basket();
    basket.setWidgets(java.util.List.of(new Widget()));

    PSBeanValidationException ex =
        assertThrows(
            PSBeanValidationException.class,
            () -> PSBeanValidationUtils.getValidationErrorsOrFailIfInvalid(basket));

    assertTrue(ex.hasErrors(), "thrown exception must carry the binding result");
    PSValidationErrors errors = ex.getValidationErrors();
    assertNotNull(errors);
    assertEquals(1, errorTotal(errors));
  }

  @Test
  @DisplayName("valid bean returns empty errors without throwing")
  void failIfInvalidReturnsEmptyForValidBean() throws Exception {
    Widget widget = new Widget();
    widget.setName("hero");
    Basket basket = new Basket();
    basket.setWidgets(java.util.List.of(widget));

    PSValidationErrors errors =
        PSBeanValidationUtils.getValidationErrorsOrFailIfInvalid(basket);
    assertNotNull(errors);
    assertEquals(0, errorTotal(errors));
  }

  @Test
  @DisplayName("cause-only wrapper yields empty validation errors instead of NPE")
  void causeOnlyWrapperGetValidationErrorsIsEmptyNotNpe() {
    PSBeanValidationException ex = new PSBeanValidationException(new RuntimeException("boom"));
    PSValidationErrors errors = ex.getValidationErrors();
    assertNotNull(errors);
    assertEquals(0, errorTotal(errors));
  }

  private static int errorTotal(PSValidationErrors errors) {
    return errors.getFieldErrors().size() + errors.getGlobalErrors().size();
  }
}
