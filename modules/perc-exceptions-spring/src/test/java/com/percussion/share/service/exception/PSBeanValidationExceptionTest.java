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
package com.percussion.share.service.exception;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Behavioral coverage for {@link PSBeanValidationException} constructors that install the Spring
 * binding result without overridable method calls (issue #2017 this-escape remediation).
 */
public class PSBeanValidationExceptionTest {

  @Test
  @DisplayName("target+method constructor seeds object name and empty errors")
  void targetMethodConstructorSeedsBindingResult() {
    Object target = new Object();
    PSBeanValidationException ex =
        new PSBeanValidationException(target, "com.example.Bean");

    assertEquals("com.example.Bean", ex.getObjectName());
    assertFalse(ex.hasErrors());
    assertEquals(0, ex.getErrorCount());
  }

  @Test
  @DisplayName("message+cause constructor records cause as global rejection")
  void messageCauseConstructorRejectsCause() {
    RuntimeException cause = new RuntimeException("boom");
    PSBeanValidationException ex =
        new PSBeanValidationException(new Object(), "bean", "detail", cause);

    assertTrue(ex.hasErrors());
    assertTrue(ex.hasGlobalErrors());
    assertEquals(RuntimeException.class.getCanonicalName(), ex.getGlobalError().getCode());
    assertSame(cause, ex.getCause());
  }

  @Test
  @DisplayName("throwIfInvalid returns this when no errors")
  void throwIfInvalidReturnsWhenClean() throws Exception {
    PSBeanValidationException ex = new PSBeanValidationException(new Object(), "bean");
    assertSame(ex, ex.throwIfInvalid());
  }

  @Test
  @DisplayName("rejectValue with leaf field of a nested bean records a global error (#9282)")
  void rejectValueWithUnreadableNestedFieldRecordsGlobalErrorInsteadOfThrowing() {
    // Oval reports nested violations by leaf name ("templateId"), which Spring cannot bind
    // against the root bean. Pre-fix this threw NotReadablePropertyException, masking the
    // validation failure; the wrapper must fall back to a global rejection.
    PSBeanValidationException ex = new PSBeanValidationException(new RootBean(), "root");
    ex.rejectValue("templateId", "assign.badTemplateId", "Template id must not be blank");

    assertTrue(ex.hasErrors());
    assertTrue(ex.hasGlobalErrors());
    assertEquals("assign.badTemplateId", ex.getGlobalError().getCode());
    assertEquals("Template id must not be blank", ex.getGlobalError().getDefaultMessage());

    // The 4-arg overload keeps its interpolation args on the same fallback path.
    PSBeanValidationException withArgs = new PSBeanValidationException(new RootBean(), "root");
    withArgs.rejectValue("templateId", "assign.badTemplateId", new Object[] {"x"}, "id {0} blank");
    assertTrue(withArgs.hasGlobalErrors());
    assertEquals("assign.badTemplateId", withArgs.getGlobalError().getCode());
  }

  @Test
  @DisplayName("rejectValue with a readable root field still records a field error")
  void rejectValueWithReadableFieldStillRecordsFieldError() {
    PSBeanValidationException ex = new PSBeanValidationException(new RootBean(), "root");
    ex.rejectValue("name", "root.badName", "Name must not be blank");

    assertTrue(ex.hasErrors());
    assertTrue(ex.hasFieldErrors());
    assertEquals("name", ex.getFieldError().getField());
    assertEquals("root.badName", ex.getFieldError().getCode());
  }

  /** Root bean whose nested entries own leaf properties the root itself does not expose. */
  public static class RootBean {
    private String name;
    private java.util.List<ChildBean> children = new java.util.ArrayList<>();

    public String getName() {
      return name;
    }

    public void setName(String name) {
      this.name = name;
    }

    public java.util.List<ChildBean> getChildren() {
      return children;
    }

    public void setChildren(java.util.List<ChildBean> children) {
      this.children = children;
    }
  }

  /** Nested entry bean: {@code templateId} is readable on the child, not on the root. */
  public static class ChildBean {
    private String templateId;

    public String getTemplateId() {
      return templateId;
    }

    public void setTemplateId(String templateId) {
      this.templateId = templateId;
    }
  }
}
