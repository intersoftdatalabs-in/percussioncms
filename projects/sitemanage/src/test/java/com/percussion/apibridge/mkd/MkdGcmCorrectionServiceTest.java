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

package com.percussion.apibridge.mkd;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.i18n.I18nCorrectionSubmission;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class MkdGcmCorrectionServiceTest {

  @Test
  public void postCorrectionFailsFastWhenGcmSdkUnavailable() {
    MkdGcmCorrectionService service = new MkdGcmCorrectionService();
    I18nCorrectionSubmission body = new I18nCorrectionSubmission();
    body.setEmail("u@example.com");
    body.setLocale("en-us");

    IllegalStateException ex =
        assertThrows(IllegalStateException.class, () -> service.postCorrection(body));

    String message = ex.getMessage().toLowerCase();
    assertTrue(message.contains("not available"), message);
    assertTrue(message.contains("mkd-gcm-sdk"), message);
    assertTrue(message.contains("not submitted"), message);
  }

  @Test
  public void postCorrectionFailsFastWithoutBody() {
    MkdGcmCorrectionService service = new MkdGcmCorrectionService();
    assertThrows(IllegalStateException.class, () -> service.postCorrection(null));
  }
}
