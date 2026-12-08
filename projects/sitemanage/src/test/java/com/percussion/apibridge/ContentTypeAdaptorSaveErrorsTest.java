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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.IPSWebserviceErrors;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorsException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Direct coverage for the decomposed save-error helpers (issue #7890).
 *
 * <p>{@code formatSaveErrors} and {@code firstSaveErrorMessage} were the next
 * cognitive-complexity hotspots in {@code ContentTypeAdaptor} after the
 * choice-catalog slice; the per-entry branches were extracted into
 * single-purpose helpers. These tests lock the exact formatting behavior —
 * null guards, per-entry fallbacks, blank filtering, and join semantics — so
 * the pure refactor cannot drift.
 */
@Tag("UnitTest")
class ContentTypeAdaptorSaveErrorsTest {

  private final IPSGuid guid = new PSGuid(PSTypeEnum.NODEDEF, 311L);

  // formatSaveErrors — guards

  @Test
  void formatSaveErrors_nullAndEmpty() {
    // Given no exception at all
    // When formatting
    // Then the unknown-error fallback is returned
    assertEquals("unknown error", ContentTypeAdaptor.formatSaveErrors(null));

    // Given an exception with no nested errors and no message
    PSErrorsException empty = new PSErrorsException();
    // When formatting
    // Then the unknown-error fallback is returned
    assertEquals("unknown error", ContentTypeAdaptor.formatSaveErrors(empty));
  }

  @Test
  void formatSaveErrors_emptyErrorsFallsBackToExceptionMessage() {
    // Given an exception with no nested errors but its own message
    PSErrorsException withMessage =
        new PSErrorsException() {
          @Override
          public String getMessage() {
            return "top-level boom";
          }
        };
    // When formatting
    // Then the top-level message is surfaced
    assertEquals("top-level boom", ContentTypeAdaptor.formatSaveErrors(withMessage));
  }

  // formatSaveErrors — per-entry behavior

  @Test
  void formatSaveErrors_surfacesTypedErrorMessage() {
    // Given a nested PSErrorException carrying a design-save detail
    PSErrorsException errors = new PSErrorsException();
    errors.addError(
        guid,
        new PSErrorException(
            IPSWebserviceErrors.SAVE_FAILED,
            "PSSystemValidationException: exit does not implement IPSRequestPreProcessor",
            "stack"));
    // When formatting
    // Then the nested detail is surfaced verbatim
    assertTrue(ContentTypeAdaptor.formatSaveErrors(errors).contains("does not implement"));
  }

  @Test
  void formatSaveErrors_joinsMultipleEntriesWithSeparator() {
    // Given two nested errors of different shapes
    PSErrorsException errors = new PSErrorsException();
    errors.addError(guid, new PSErrorException("first problem"));
    errors.addError(new PSGuid(PSTypeEnum.NODEDEF, 312L), new RuntimeException("second problem"));
    // When formatting
    String text = ContentTypeAdaptor.formatSaveErrors(errors);
    // Then both messages appear joined with "; "
    assertTrue(text.contains("first problem"));
    assertTrue(text.contains("second problem"));
    assertTrue(text.contains("; "));
  }

  @Test
  void formatSaveErrors_blankEntriesFallBackToTopLevelMessage() {
    // Given nested errors that carry no usable message
    PSErrorsException errors =
        new PSErrorsException() {
          @Override
          public String getMessage() {
            return "top-level detail";
          }
        };
    errors.addError(guid, "   ");
    // When formatting
    // Then the top-level message is used instead of an empty join
    assertEquals("top-level detail", ContentTypeAdaptor.formatSaveErrors(errors));
  }

  @Test
  void formatSaveErrors_plainObjectEntryUsesToString() {
    // Given a non-exception error-map value
    PSErrorsException errors = new PSErrorsException();
    errors.addError(guid, "plain failure detail");
    // When formatting
    // Then its toString is surfaced
    assertEquals("plain failure detail", ContentTypeAdaptor.formatSaveErrors(errors));
  }

  // formatSingleSaveError / collectSaveErrorParts / fallbackSaveErrorMessage

  @Test
  void formatSingleSaveError_branches() {
    // Given a typed error with an error message
    assertEquals(
        "typed detail",
        ContentTypeAdaptor.formatSingleSaveError(new PSErrorException("typed detail")));
    // Given a null entry
    assertEquals("", ContentTypeAdaptor.formatSingleSaveError(null));
    // Given a plain object
    assertEquals("plain", ContentTypeAdaptor.formatSingleSaveError("  plain  "));
    // Given a blank object
    assertEquals("", ContentTypeAdaptor.formatSingleSaveError("   "));
  }

  @Test
  void collectSaveErrorParts_dropsBlanksAndTrims() {
    // Given a mix of usable and blank entries
    List<String> parts =
        ContentTypeAdaptor.collectSaveErrorParts(List.of("  a  ", "   ", "", "b"));
    // When collecting
    // Then only trimmed non-blank messages survive
    assertEquals(List.of("a", "b"), parts);
  }

  @Test
  void fallbackSaveErrorMessage_prefersMessageOverUnknown() {
    // Given exceptions with and without messages
    assertEquals(
        "top",
        ContentTypeAdaptor.fallbackSaveErrorMessage(
            new PSErrorsException() {
              @Override
              public String getMessage() {
                return "top";
              }
            }));
    assertEquals(
        "unknown error", ContentTypeAdaptor.fallbackSaveErrorMessage(new PSErrorsException()));
  }

  // firstSaveErrorMessage / firstSaveErrorText

  @Test
  void firstSaveErrorMessage_guards() {
    // Given null or empty error maps
    // When asking for the first message
    // Then null is returned
    assertNull(ContentTypeAdaptor.firstSaveErrorMessage(null));
    assertNull(ContentTypeAdaptor.firstSaveErrorMessage(new HashMap<>()));
  }

  @Test
  void firstSaveErrorMessage_prefersFirstThrowableMessage() {
    // Given a throwable nested error
    Map<IPSGuid, Object> errors = new HashMap<>();
    errors.put(guid, new PSErrorException("SAVE_FAILED save failed: boom"));
    // When asking for the first message
    // Then the nested message is surfaced
    assertEquals(
        "SAVE_FAILED save failed: boom", ContentTypeAdaptor.firstSaveErrorMessage(errors));
  }

  @Test
  void firstSaveErrorMessage_skipsBlankBeforeUsable() {
    // Given a blank throwable followed by a usable plain entry
    Map<IPSGuid, Object> errors = new HashMap<>();
    errors.put(guid, new RuntimeException("   "));
    errors.put(new PSGuid(PSTypeEnum.NODEDEF, 312L), "usable detail");
    // When asking for the first message
    // Then the blank entry is skipped
    assertEquals("usable detail", ContentTypeAdaptor.firstSaveErrorMessage(errors));
  }

  @Test
  void firstSaveErrorMessage_allBlankYieldsNull() {
    // Given only blank entries
    Map<IPSGuid, Object> errors = new HashMap<>();
    errors.put(guid, new RuntimeException("   "));
    errors.put(new PSGuid(PSTypeEnum.NODEDEF, 312L), "   ");
    // When asking for the first message
    // Then null is returned
    assertNull(ContentTypeAdaptor.firstSaveErrorMessage(errors));
  }

  @Test
  void firstSaveErrorText_branches() {
    // Given a throwable with a message
    assertEquals(
        "boom", ContentTypeAdaptor.firstSaveErrorText(new RuntimeException("  boom  ")));
    // Given a throwable without a message
    assertNull(ContentTypeAdaptor.firstSaveErrorText(new RuntimeException()));
    // Given null
    assertNull(ContentTypeAdaptor.firstSaveErrorText(null));
    // Given a blank plain entry
    assertNull(ContentTypeAdaptor.firstSaveErrorText("   "));
    // Given a usable plain entry
    assertEquals("detail", ContentTypeAdaptor.firstSaveErrorText("  detail  "));
  }
}
