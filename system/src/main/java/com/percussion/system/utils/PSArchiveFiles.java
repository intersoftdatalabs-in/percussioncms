/*
 * Copyright (c) 2025 Intersoft Data Labs, Inc.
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

package com.percussion.system.utils;

import com.percussion.cms.IPSConstants;
import com.percussion.security.validation.PathValidation;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FilenameFilter;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Enumeration;
import java.util.Objects;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import java.util.jar.JarOutputStream;
import java.util.jar.Manifest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/** Utility class for working with archives. */
public class PSArchiveFiles {
  private static final Logger log = LogManager.getLogger(IPSConstants.PACKAGING_LOG);

  /**
   * Opens the specified archive file. The classes calling this method are responsible for closing
   * this file.
   *
   * @param archiveName The name of the archive. This should include the path also, must not be
   *     <code>null</code>.
   * @param type The type of the archive. If it is <code>null</code> or not equal to {@link
   *     #JAR_FILE_TYPE}, assumes archive is of type <code>ZipFile</code>.
   * @return archive file, never <code>null</code>.
   * @throws IllegalArgumentException if archiveName is <code>null</code>.
   * @throws IOException if an error occurs opening the archive.
   */
  public static ZipFile openArchive(String archiveName, String type) throws IOException {
    // validate input
    Objects.requireNonNull(archiveName, "archiveName may not be null");

    var archiveType = type != null ? type : ZIP_FILE_TYPE;

    // open the zip file
    var archiveFile = new File(archiveName);

    if (archiveType.equalsIgnoreCase(JAR_FILE_TYPE)) return new JarFile(archiveFile);
    else return new ZipFile(archiveFile);
  }

  /**
   * Locates the specified file in the archive and returns it as an InputStream.
   *
   * @param archiveFile The archive file in which the file entry to be read. May not be <code>null
   *     </code> and must not be closed.
   * @param name The name of the file to retrieve. Must have the path same as the path specified in
   *     archive for this entry.
   * @return the inputstream. Never <code>null</code>. Caller must close when finished with it.
   * @throws IOException if an error occurs reading from the archive or if file is not found in
   *     archive.
   * @throws ZipException if a ZIP format error has occurred.
   * @throws IllegalStateException if archiveFile has been closed.
   */
  public static InputStream getFile(ZipFile archiveFile, String name)
      throws IOException, ZipException {
    // validate input
    Objects.requireNonNull(archiveFile, "Archive file to read may not be null");
    Objects.requireNonNull(name, "File entry name may not be null");

    // get the zip entry for the specified file
    var entry = archiveFile.getEntry(name);
    if (entry == null) {
      var entries = archiveFile.entries();
      while (entries.hasMoreElements()) {
        var ent = entries.nextElement();
        System.out.println(ent.getName());
      }
      throw new IOException(
          "Archive File Entry " + name + " not found in " + archiveFile.getName());
    }

    // get the inputstream for that entry
    return archiveFile.getInputStream(entry);
  }

  /**
   * Locates the specified file in the archive and returns its size
   *
   * @param archiveFile The archive file in which the file entry to be read. May not be <code>null
   *     </code> and must not be closed.
   * @param name The name of the file to retrieve. Must have the path same as the path specified in
   *     archive for this entry.
   * @return the file size. Never negative.
   * @throws IOException if an error occurs reading from the archive or if file is not found in
   *     archive.
   * @throws ZipException if a ZIP format error has occurred.
   * @throws IllegalStateException if archiveFile has been closed.
   */
  public static int getFileSize(ZipFile archiveFile, String name) throws IOException, ZipException {
    Objects.requireNonNull(archiveFile, "Archive file to read may not be null");
    Objects.requireNonNull(name, "File entry name may not be null");

    // get the zip entry for the specified file
    var entry = archiveFile.getEntry(name);
    if (entry == null) {
      throw new IOException(
          "Archive File Entry " + name + " not found in " + archiveFile.getName());
    }

    // get the file size
    return (int) entry.getSize();
  }

  /**
   * Creates the specified archive file and opens output stream to it. The classes calling this
   * method are responsible for closing the stream.
   *
   * @param archive The file to create. May not be <code>null</code>. If it exists it will be
   *     replaced.
   * @param type The type of the archive. If it is <code>null</code> or not equal to {@link
   *     #JAR_FILE_TYPE}, assumes archive is of type {@link #ZIP_FILE_TYPE}.
   * @param manifest the manifest which can be set to output stream if it is not <code>null</code>
   *     and archive is of type {@link #JAR_FILE_TYPE}, otherwise it is ignored.
   * @return the archive output stream, never <code>null</code>.
   * @throws IllegalArgumentException if archive is <code>null</code>.
   * @throws IOException if error occurs creating the archive.
   */
  public static ZipOutputStream createArchive(File archive, String type, Manifest manifest)
      throws IOException {
    Objects.requireNonNull(archive, "archive may not be null");

    var archiveType = type != null ? type : ZIP_FILE_TYPE;
    var fout = new FileOutputStream(archive);

    if (archiveType.equalsIgnoreCase(JAR_FILE_TYPE)) {
      return manifest != null ? new JarOutputStream(fout, manifest) : new JarOutputStream(fout);
    } else {
      return new ZipOutputStream(fout);
    }
  }

  /**
   * Adds passed in file or directory and files under the directory(if the passed in file object is
   * directory) to archive. If the <code>file</code> is directory, <code>filter</code> can be passed
   * to get list of files to add.
   *
   * @param archiveOutputStream The archive stream to which files should be added, may not be <code>
   *     null</code>.
   * @param file The file to add to archive, may not be <code>null</code>.
   * @param rootPath the path to which the file being added to archive should be relative. If this
   *     is <code>null</code> or the file is not under one of the directories of the <code>rootPath
   *     </code>, the passed in file's canonical path is added as path to the entry in the archive.
   * @param filter the filter used to get list of files to add if the passed in file is a directory.
   *     If this is <code>null</code> all files and subdirectories under the passed in directory
   *     will be added.
   * @param out The names of files being added to archive are written to this stream. Useful for
   *     debugging. If it is <code>null</code>, ignored logging.
   * @throws IllegalArgumentException if <code>archiveOutputStream</code> or <code>file</code> is
   *     <code>null</code>.
   * @throws IOException if file can not be added to archive.
   * @throws ZipException if a ZIP format error has occurred.
   */
  public static void addFilesToArchive(
      ZipOutputStream archiveOutputStream,
      File file,
      String rootPath,
      FilenameFilter filter,
      OutputStream out)
      throws IOException, ZipException {
    Objects.requireNonNull(
        archiveOutputStream, "The archive stream to which files should be added may not be null");
    Objects.requireNonNull(file, "The file or directory to be added may not be null");

    var filePath = file.getCanonicalPath();

    if (rootPath != null
        && filePath.length() > rootPath.length()
        && filePath.substring(0, rootPath.length()).equalsIgnoreCase(rootPath)) {
      filePath = filePath.substring(rootPath.length());
    }

    PrintWriter pw = null;
    if (out != null) {
      pw = new PrintWriter(out, true);
    }

    if (file.isDirectory()) {
      var files = filter == null ? file.listFiles() : file.listFiles(filter);

      if (files != null && files.length > 0) {
        for (var subFile : files) {
          addFilesToArchive(archiveOutputStream, subFile, rootPath, filter, out);
        }
      } else {
        if (pw != null) pw.println(filePath);

        // add forward slash at the end to make the entry as directory entry
        if (!filePath.endsWith("/")) filePath += "/";
        archiveFile(archiveOutputStream, filePath, file);
      }
    } else {
      if (pw != null) pw.println(filePath);
      archiveFile(archiveOutputStream, filePath, file);
    }
  }

  /**
   * Creates the specified file or directory entry in the archive and copies the contents to archive
   * if it is a file.
   *
   * <p>Version of {@link #archiveFile(ZipOutputStream, String, File)} with an additional <code>
   * extra</code> parameter described below.
   *
   * @param extra the value to be set in the optional extra field data for the entry corresponding
   *     to the specified file entry, may be <code>null</code>
   */
  public static void archiveFile(
      ZipOutputStream archiveOutputStream, String fileEntryPath, File sourceFile, byte[] extra)
      throws IOException, ZipException {
    Objects.requireNonNull(
        archiveOutputStream, "The archive stream to which file should be added may not be null");
    Objects.requireNonNull(fileEntryPath, "The path for this file entry may not be null");
    Objects.requireNonNull(sourceFile, "The source file may not be null");

    // Add entry to output stream.
    ZipEntry entry =
        archiveOutputStream instanceof JarOutputStream
            ? new JarEntry(fileEntryPath)
            : new ZipEntry(fileEntryPath);

    if (extra != null) entry.setExtra(extra);

    try {
      archiveOutputStream.putNextEntry(entry);

      if (sourceFile.isFile()) {
        // read in file and write it out using try-with-resources
        try (var in = new FileInputStream(sourceFile)) {
          var buf = new byte[1024];
          int len;
          while ((len = in.read(buf)) > 0) {
            archiveOutputStream.write(buf, 0, len);
          }
        }
      }
    } catch (ZipException e) {
      if (e.getMessage().contains("duplicate entry")) {
        log.warn("Skipping duplicate entry: {} in package archive.", fileEntryPath);
      } else {
        throw e;
      }
    }
    archiveOutputStream.closeEntry();
  }

  /**
   * Creates the specified file or directory entry in the archive and copies the contents to archive
   * if it is a file.
   *
   * @param archiveOutputStream The archive stream to which file should be added, may not be <code>
   *     null</code>.
   * @param fileEntryPath The path with filename for the file entry that will be created in the
   *     archive. Generally path should be a path relative to the directory to which this archive
   *     need to be extracted, may not be <code>null</code>.
   * @param sourceFile The file to add, may not be <code>null</code>.
   * @throws IllegalArgumentException if any param is <code>null</code>.
   * @throws IOException if the source file is not found or if there is an error writing to the
   *     archive.
   * @throws ZipException if a ZIP format error has occurred.
   * @see #createArchive for creating archive output stream.
   */
  public static void archiveFile(
      ZipOutputStream archiveOutputStream, String fileEntryPath, File sourceFile)
      throws IOException, ZipException {
    archiveFile(archiveOutputStream, fileEntryPath, sourceFile, null);
  }

  /**
   * Extracts all files in the archive to the specified directory. If an exception happens in the
   * process of extraction, it logs the message for that entry and continues with the next entry.
   *
   * @param archiveFile The archive file from which files to be extracted, may not be <code>null
   *     </code>.
   * @param extractDir The directory to which files to be extracted, may not be <code>null</code>
   *     and should be a valid directory.
   * @param log The names of files being extracted from archive are logged to this stream. Useful
   *     for debugging. If it is <code>null</code>, ignored logging.
   * @return error message log if any in the process of extracting files, never <code>null</code>,
   *     may be empty.
   * @throws IllegalArgumentException if any param is <code>null</code>.
   * @throws IOException if error happens in the process of extracting entries of archive.
   * @throws ZipException if a ZIP format error has occurred.
   */
  public static String extractFilesFromArchive(
      ZipFile archiveFile, String extractDir, OutputStream log) throws IOException, ZipException {
    if (archiveFile == null)
      throw new IllegalArgumentException("Archive file to extract from can not be null.");

    if (extractDir == null)
      throw new IllegalArgumentException(
          "The directory to which files to be extracted can not be null.");

    File directory = new File(extractDir);
    if (!(directory.exists() && directory.isDirectory()))
      throw new IllegalArgumentException(
          "The directory to which files to be extracted must exist.");

    String errorMsg = "";

    PrintWriter pw = null;
    if (log != null) {
      pw = new PrintWriter(log, true);
      pw.println("Extracting files from archive");
    }

    // Resolve once; all entry paths are validated against this base (CWE-22 / java/zipslip #723).
    // baseDir is the pre-checked extract directory. extractDir is a method-local String
    // parameter — the former loop mutation "extractDir += File.separator" was only used
    // when building File paths inside this method and was never visible to callers.
    File baseDir = directory;

    for (Enumeration<? extends ZipEntry> files = archiveFile.entries(); files.hasMoreElements(); ) {
      ZipEntry entry = files.nextElement();

      String name = entry.getName();
      // don't extract manifest file
      if (name.equals(JarFile.MANIFEST_NAME)) continue;

      if (pw != null) pw.println(name);

      // Strip trailing directory separator for directory entries so constructSafePath sees
      // a clean relative path. ZIP entries use '/'; also strip '\\' for non-standard archives.
      String relativeName = name;
      if (entry.isDirectory()) {
        while (relativeName.endsWith("/") || relativeName.endsWith("\\")) {
          relativeName = relativeName.substring(0, relativeName.length() - 1);
        }
      }
      if (relativeName.isEmpty() || ".".equals(relativeName)) {
        continue;
      }

      // Validate BEFORE any mkdirs / open: prior code used new File(extractDir, dir) for
      // parent creation with the raw entry name (CodeQL java/zipslip #723 on entry.getName()).
      // PathValidation.constructSafePath rejects absolute paths and .. traversal (CWE-22).
      File safeFile = PathValidation.constructSafePath(baseDir, relativeName);

      if (entry.isDirectory()) {
        if (!safeFile.exists() && !safeFile.mkdirs()) {
          return "Could not make directory " + safeFile.getCanonicalPath();
        }
        continue;
      }

      File parent = safeFile.getParentFile();
      if (parent != null && !parent.exists() && !parent.mkdirs()) {
        return "Could not make directory " + parent.getCanonicalPath();
      }

      InputStream in = null;
      FileOutputStream out = null;

      try {
        in = archiveFile.getInputStream(entry);
        out = new FileOutputStream(safeFile);

        byte[] buf = new byte[1024];
        int len;
        while ((len = in.read(buf)) > 0) {
          out.write(buf, 0, len);
        }

        in.close();
        out.close();
      } catch (IOException ioe) {
        errorMsg = "Error extracting file " + entry.getName() + "\n";
        errorMsg += ioe.getLocalizedMessage() + "\n";
        try {
          if (in != null) in.close();
        } catch (IOException e) {
          // do nothing
        }
        try {
          if (out != null) out.close();
        } catch (IOException e) {
          // do nothing
        }
        return errorMsg;
      }
    }

    return errorMsg;
  }

  /**
   * Returns the extra field data for the entry corresponding to the supplied file ref, or <code>
   * null</code> if an enry for the supplied file ref does not exist in the archive or the entry
   * does not have extra field data.
   *
   * @param archiveFile The archive file from which extra field data is to be retrieved. May not be
   *     <code>null</code>.
   * @param archiveEntryPath The path of the file in the archive whose entry stores extra field
   *     data. May not be <code>null</code> or empty.
   * @return the extra field data for the entry, or <code>null</code> if an enry for the supplied
   *     file ref does not exist in the archive or the entry does not have extra field data.
   * @throws IllegalArgumentException if <code>archiveFile</code> is <code>null</code> or <code>
   *     archiveEntryPath</code> is <code>null</code> or empty
   */
  public static byte[] getExtra(ZipFile archiveFile, String archiveEntryPath) {
    if (archiveFile == null) throw new IllegalArgumentException("Archive file may not be null.");

    if ((archiveEntryPath == null) || (archiveEntryPath.trim().length() < 1))
      throw new IllegalArgumentException("archiveEntryPath may not be null or empty.");

    ZipEntry entry = archiveFile.getEntry(archiveEntryPath);
    if (entry != null) return entry.getExtra();
    return null;
  }

  /**
   * Sets the optional extra field data for the entry corresponding to the supplied file ref.
   *
   * @param archiveFile The archive file in which extra field data is to be set. May not be <code>
   *     null</code>.
   * @param archiveEntryPath The path of the file in the archive whose entry will store the extra
   *     field data. May not be <code>null</code> or empty.
   * @param extra the extra field data bytes to store in the archive, may not be <code>null</code>
   *     and its length should not exceed 0xFFFFF bytes
   * @throws IllegalArgumentException if <code>archiveFile</code> is <code>null</code> or <code>
   *     archiveEntryPath</code> is <code>null</code> or empty or if <code>extra</code> is <code>
   *     null</code> or if its length is greater than 0xFFFFF bytes or if no entry is found in the
   *     archive file corresponding to supplied file ref
   */
  public static void setExtra(ZipFile archiveFile, String archiveEntryPath, byte[] extra) {
    if (archiveFile == null) throw new IllegalArgumentException("Archive file may not be null.");

    if ((archiveEntryPath == null) || (archiveEntryPath.trim().length() < 1))
      throw new IllegalArgumentException("archiveEntryPath may not be null or empty.");

    if (extra == null) throw new IllegalArgumentException("extra may not be null");

    ZipEntry entry = archiveFile.getEntry(archiveEntryPath);
    if (entry != null) entry.setExtra(extra);
  }

  /**
   * Encodes a package archive type as a standards-compliant ZIP extra field (header id + little
   * endian data size + UTF-8 payload). Writing the raw type bytes as the ZIP extra field produced
   * an invalid CEN header that JDK 25+ rejects on read (#8549).
   *
   * @param archiveType the archive type name (for example {@code normal}, {@code sample}), may be
   *     {@code null}.
   * @return the encoded extra field bytes, or {@code null} when {@code archiveType} is
   *     {@code null}.
   */
  public static byte[] encodeArchiveTypeExtra(String archiveType) {
    if (archiveType == null) {
      return null;
    }
    byte[] data = archiveType.getBytes(StandardCharsets.UTF_8);
    if (data.length > 0xFFFF) {
      throw new IllegalArgumentException("archiveType extra payload is too large");
    }
    ByteBuffer buffer = ByteBuffer.allocate(4 + data.length).order(ByteOrder.LITTLE_ENDIAN);
    buffer.putShort((short) ARCHIVE_TYPE_EXTRA_HEADER_ID);
    buffer.putShort((short) data.length);
    buffer.put(data);
    return buffer.array();
  }

  /**
   * Decodes an archive type from a ZIP extra field written by {@link
   * #encodeArchiveTypeExtra(String)}. Legacy raw extra bytes (pre-#8549) are accepted for
   * backward compatibility when readable.
   *
   * @param extra the ZIP extra field bytes, may be {@code null} or empty.
   * @return the archive type, or {@code null} when no usable value is present.
   */
  public static String decodeArchiveTypeExtra(byte[] extra) {
    if (extra == null || extra.length == 0) {
      return null;
    }
    int offset = 0;
    while (offset + 4 <= extra.length) {
      int headerId = (extra[offset] & 0xFF) | ((extra[offset + 1] & 0xFF) << 8);
      int size = (extra[offset + 2] & 0xFF) | ((extra[offset + 3] & 0xFF) << 8);
      int dataStart = offset + 4;
      long dataEnd = (long) dataStart + size;
      if (dataEnd > extra.length) {
        if (headerId == ARCHIVE_TYPE_EXTRA_HEADER_ID) {
          return null;
        }
        return new String(extra, StandardCharsets.UTF_8);
      }
      if (headerId == ARCHIVE_TYPE_EXTRA_HEADER_ID) {
        return new String(extra, dataStart, size, StandardCharsets.UTF_8);
      }
      offset = (int) dataEnd;
    }
    if (offset == extra.length) {
      // Valid structured extra records, none of them the archive type.
      return null;
    }
    // Legacy raw extra bytes (pre-#8549) for backward compatibility where readable.
    return new String(extra, StandardCharsets.UTF_8);
  }

  /** ZIP extra-field header id for the Percussion archive type payload (0x5058). */
  private static final int ARCHIVE_TYPE_EXTRA_HEADER_ID = 0x5058;

  /** Constant to indicate 'zip' file type of archive file. * */
  public static final String ZIP_FILE_TYPE = "zip";

  /** Constant to indicate 'jar' file type of archive file. * */
  public static final String JAR_FILE_TYPE = "jar";
}
