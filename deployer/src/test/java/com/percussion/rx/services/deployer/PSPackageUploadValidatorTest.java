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
package com.percussion.rx.services.deployer;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.rx.services.deployer.PSPackageUploadValidator.PSPackageValidationException;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.apache.cxf.jaxrs.ext.multipart.Attachment;
import org.apache.cxf.jaxrs.ext.multipart.ContentDisposition;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Unit tests for fail-closed {@code .ppkg} upload validation (#8398). */
class PSPackageUploadValidatorTest {

  @TempDir Path tempDir;

  @Test
  void validateFilename_acceptsPpkgBasenameAndNormalizesExtension() throws Exception {
    assertEquals("perc.Test.ppkg", PSPackageUploadValidator.validateFilename("perc.Test.ppkg"));
    assertEquals("My.Pkg.ppkg", PSPackageUploadValidator.validateFilename("My.Pkg.PPKG"));
  }

  @Test
  void validateFilename_rejectsNonPpkgNames() {
    PSPackageValidationException ex =
        assertThrows(
            PSPackageValidationException.class,
            () -> PSPackageUploadValidator.validateFilename("notes.txt"));
    assertTrue(ex.getMessage().contains("Only .ppkg"));
    assertThrows(
        PSPackageValidationException.class,
        () -> PSPackageUploadValidator.validateFilename(""));
    assertThrows(
        PSPackageValidationException.class,
        () -> PSPackageUploadValidator.validateFilename(null));
    assertThrows(
        PSPackageValidationException.class,
        () -> PSPackageUploadValidator.validateFilename(".ppkg"));
  }

  @Test
  void validateFilename_rejectsPathTraversalAndSeparators() {
    for (String bad :
        List.of("../evil.ppkg", "dir/evil.ppkg", "dir\\evil.ppkg", "C:evil.ppkg", "a..b.ppkg")) {
      PSPackageValidationException ex =
          assertThrows(
              PSPackageValidationException.class,
              () -> PSPackageUploadValidator.validateFilename(bad),
              bad);
      assertTrue(
          ex.getMessage().contains("path") || ex.getMessage().contains("invalid"), ex.getMessage());
    }
  }

  @Test
  void packageNameFromArchiveFileName_stripsExtension() {
    assertEquals(
        "perc.Test",
        PSPackageUploadValidator.packageNameFromArchiveFileName("perc.Test.ppkg"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPackageUploadValidator.packageNameFromArchiveFileName("not-a-package.zip"));
  }

  @Test
  void selectAttachment_prefersFilePartAndFailsClosedWhenAbsent() throws Exception {
    Attachment noFile = mock(Attachment.class);
    when(noFile.getContentDisposition()).thenReturn(new ContentDisposition("form-data; name=\"x\""));
    Attachment filePart = mock(Attachment.class);
    when(filePart.getContentDisposition())
        .thenReturn(new ContentDisposition("form-data; name=\"file\"; filename=\"a.ppkg\""));

    assertEquals(filePart, PSPackageUploadValidator.selectAttachment(List.of(noFile, filePart)));
    assertThrows(
        PSPackageValidationException.class,
        () -> PSPackageUploadValidator.selectAttachment(List.of()));
    assertThrows(
        PSPackageValidationException.class,
        () -> PSPackageUploadValidator.selectAttachment(null));
  }

  @Test
  void copyValidated_acceptsZipMagicAndWritesBytes() throws Exception {
    Path target = tempDir.resolve("upload.ppkg");
    byte[] payload = new byte[] {0x50, 0x4B, 0x03, 0x04, 1, 2, 3};
    PSPackageUploadValidator.copyValidated(
        new ByteArrayInputStream(payload), target, 1024L);
    assertEquals(payload.length, Files.size(target));
  }

  @Test
  void copyValidated_handlesSingleByteChunkedStream() throws Exception {
    Path target = tempDir.resolve("dribble.ppkg");
    byte[] payload = new byte[] {0x50, 0x4B, 0x03, 0x04, 5};
    InputStream dribble =
        new FilterInputStream(new ByteArrayInputStream(payload)) {
          @Override
          public int read(byte[] b, int off, int len) throws IOException {
            return super.read(b, off, Math.min(1, len));
          }
        };
    PSPackageUploadValidator.copyValidated(dribble, target, 1024L);
    assertArrayEquals(payload, Files.readAllBytes(target));
  }

  @Test
  void copyValidated_rejectsEmptyNonZipAndOversizedPayloads() throws Exception {
    Path target = tempDir.resolve("bad.ppkg");
    assertThrows(
        PSPackageValidationException.class,
        () -> PSPackageUploadValidator.copyValidated(null, target, 1024L));
    assertThrows(
        PSPackageValidationException.class,
        () ->
            PSPackageUploadValidator.copyValidated(
                new ByteArrayInputStream(new byte[0]), target, 1024L));
    assertThrows(
        PSPackageValidationException.class,
        () ->
            PSPackageUploadValidator.copyValidated(
                new ByteArrayInputStream("not-a-zip".getBytes(StandardCharsets.UTF_8)),
                target,
                1024L));
    byte[] tooLarge = new byte[] {0x50, 0x4B, 1, 2, 3, 4, 5};
    PSPackageValidationException ex =
        assertThrows(
            PSPackageValidationException.class,
            () ->
                PSPackageUploadValidator.copyValidated(
                    new ByteArrayInputStream(tooLarge), target, 4L));
    assertTrue(ex.getMessage().contains("maximum allowed size"));
  }

  @Test
  void copyValidated_handlesNullStreamPartAsValidationFailure() {
    Path target = tempDir.resolve("null.ppkg");
    InputStream in = null;
    assertThrows(
        PSPackageValidationException.class,
        () -> PSPackageUploadValidator.copyValidated(in, target, 1024L));
  }
}
