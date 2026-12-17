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

import com.percussion.deployer.client.IPSDeployConstants;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import org.apache.commons.lang3.StringUtils;
import org.apache.cxf.jaxrs.ext.multipart.Attachment;

/**
 * Validation and bounded streaming helpers for {@code .ppkg} uploads (#8398). Invalid uploads fail
 * closed with a clear message before the installer runs; the bounded copy prevents oversized or
 * empty payloads from reaching the deployment handler.
 */
public final class PSPackageUploadValidator {

  /** Required package archive extension. */
  public static final String ARCHIVE_EXTENSION = IPSDeployConstants.ARCHIVE_EXTENSION;

  /** Maximum accepted upload size (100 MB). */
  public static final long MAX_PACKAGE_BYTES = 100L * 1024L * 1024L;

  private static final int BUFFER_SIZE = 8192;

  private PSPackageUploadValidator() {}

  /** Signals a fail-closed upload validation error with an operator-readable message. */
  public static final class PSPackageValidationException extends Exception {
    private static final long serialVersionUID = 1L;

    /**
     * Creates a validation error.
     *
     * @param message the operator-readable message.
     */
    public PSPackageValidationException(String message) {
      super(message);
    }
  }

  /**
   * Selects the upload attachment that carries a file name.
   *
   * @param attachments the multipart attachments, may be {@code null} or empty.
   * @return the selected attachment, never {@code null}.
   * @throws PSPackageValidationException if no file attachment was sent.
   */
  public static Attachment selectAttachment(List<Attachment> attachments)
      throws PSPackageValidationException {
    if (attachments == null || attachments.isEmpty()) {
      throw new PSPackageValidationException("A .ppkg package file is required.");
    }
    Attachment first = null;
    for (Attachment attachment : attachments) {
      if (attachment == null) {
        continue;
      }
      if (first == null) {
        first = attachment;
      }
      var disposition = attachment.getContentDisposition();
      if (disposition != null && StringUtils.isNotBlank(disposition.getFilename())) {
        return attachment;
      }
    }
    if (first == null) {
      throw new PSPackageValidationException("A .ppkg package file is required.");
    }
    return first;
  }

  /**
   * Validates and normalizes an uploaded package file name.
   *
   * @param rawFilename the client-supplied filename, may be {@code null}.
   * @return the validated basename with a lowercase {@code .ppkg} extension, never {@code null}.
   * @throws PSPackageValidationException if the name is missing, contains a path, or is not a
   *     {@code .ppkg} archive name.
   */
  public static String validateFilename(String rawFilename)
      throws PSPackageValidationException {
    if (StringUtils.isBlank(rawFilename)) {
      throw new PSPackageValidationException("A .ppkg package file name is required.");
    }
    String name = rawFilename.trim();
    if (name.indexOf('/') >= 0
        || name.indexOf('\\') >= 0
        || name.indexOf(':') >= 0
        || name.indexOf('\0') >= 0
        || name.contains("..")) {
      throw new PSPackageValidationException(
          "Package file name must be a file name without path segments: " + name);
    }
    if (!name.toLowerCase(Locale.ROOT).endsWith(ARCHIVE_EXTENSION)) {
      throw new PSPackageValidationException(
          "Only .ppkg package files can be uploaded: " + name);
    }
    String base = name.substring(0, name.length() - ARCHIVE_EXTENSION.length());
    if (StringUtils.isBlank(base)
        || base.startsWith(".")
        || base.endsWith(".")
        || base.contains("..")
        || !base.matches("[A-Za-z0-9._-]+")) {
      throw new PSPackageValidationException("Package file name is invalid: " + name);
    }
    return base + ARCHIVE_EXTENSION;
  }

  /**
   * Derives the package descriptor name from a validated archive filename.
   *
   * @param archiveFilename the validated archive basename, assumed not {@code null}.
   * @return the package name without the {@code .ppkg} extension.
   */
  public static String packageNameFromArchiveFileName(String archiveFilename) {
    if (StringUtils.isBlank(archiveFilename)
        || !archiveFilename.toLowerCase(Locale.ROOT).endsWith(ARCHIVE_EXTENSION)) {
      throw new IllegalArgumentException("archiveFilename must end with " + ARCHIVE_EXTENSION);
    }
    return archiveFilename.substring(0, archiveFilename.length() - ARCHIVE_EXTENSION.length());
  }

  /**
   * Copies an uploaded package stream to {@code target}, failing closed on empty, non-ZIP, or
   * oversized payloads. On failure the caller is responsible for deleting a partially written
   * {@code target}.
   *
   * @param in the upload stream, may not be {@code null}.
   * @param target the temp file to write, assumed not {@code null}.
   * @param maxBytes the maximum accepted byte count.
   * @throws PSPackageValidationException if the payload is empty, not a ZIP archive, or too large.
   * @throws IOException if the stream cannot be read or written.
   */
  public static void copyValidated(InputStream in, Path target, long maxBytes)
      throws PSPackageValidationException, IOException {
    if (in == null) {
      throw new PSPackageValidationException("Package file content is required.");
    }
    byte[] header = new byte[2];
    int headerCount = 0;
    long total = 0;
    boolean headerChecked = false;
    byte[] buffer = new byte[BUFFER_SIZE];
    try (OutputStream out = Files.newOutputStream(target)) {
      int read;
      while ((read = in.read(buffer)) != -1) {
        if (read == 0) {
          continue;
        }
        int pos = 0;
        if (!headerChecked) {
          while (pos < read && headerCount < 2) {
            header[headerCount++] = buffer[pos++];
          }
          if (headerCount < 2) {
            continue;
          }
          validateZipHeader(header);
          out.write(header);
          total += 2;
          if (total > maxBytes) {
            throw tooLarge(maxBytes);
          }
          headerChecked = true;
        }
        if (pos >= read) {
          continue;
        }
        int remaining = read - pos;
        total += remaining;
        if (total > maxBytes) {
          throw tooLarge(maxBytes);
        }
        out.write(buffer, pos, remaining);
      }
    }
    if (headerCount == 0) {
      throw new PSPackageValidationException("Uploaded package file is empty.");
    }
    if (!headerChecked) {
      throw new PSPackageValidationException(
          "Uploaded file is not a valid .ppkg package archive.");
    }
  }

  private static void validateZipHeader(byte[] header) throws PSPackageValidationException {
    if (header[0] != (byte) 0x50 || header[1] != (byte) 0x4B) {
      throw new PSPackageValidationException(
          "Uploaded file is not a valid .ppkg package archive.");
    }
  }

  private static PSPackageValidationException tooLarge(long maxBytes) {
    return new PSPackageValidationException(
        "Package file exceeds the maximum allowed size of "
            + (maxBytes / (1024L * 1024L))
            + " MB.");
  }
}
