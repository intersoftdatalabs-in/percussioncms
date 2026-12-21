/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.deployer.server;

import com.percussion.cms.IPSConstants;
import com.percussion.deployer.objectstore.*;
import com.percussion.deployer.server.dependencies.PSAclDefDependencyHandler;
import com.percussion.deployer.server.dependencies.PSContentTypeDependencyHandler;
import com.percussion.deployer.server.dependencies.PSSupportFileDependencyHandler;
import com.percussion.error.PSDeployException;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.*;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import com.intsof.percussioncms.auditlog.codes.DeploymentErrorCodes;

/**
 * Handling saving and retrieving IDTypes and dependencies to and from a <code>PSArchive</code>
 * object.
 */
public class PSArchiveHandler {

  private static final Logger log = LogManager.getLogger(IPSConstants.PACKAGING_LOG);

  /**
   * Constructing the handler from a <code>PSArchive</code> object. The caller is responsible for
   * calling the {@link #close()} method when finished.
   *
   * @param archive The archive object file. It may not be <code>null</code>.
   * @throws IllegalArgumentException If any parameter is invalid.
   * @throws PSDeployException If any other error occurs.
   */
  public PSArchiveHandler(PSArchive archive) throws PSDeployException {
    if (archive == null) throw new IllegalArgumentException("archive may not be null");

    m_archive = archive;
    if (m_archive.isWriting()) m_archiveMan = new PSArchiveManifest();
    else m_archiveMan = m_archive.getArchiveManifest();
  }

  /**
   * Closes all archive resources currently maintained by this object. If the archive of the handler
   * is opened for writing, the current <code>PSArchiveManifest</code> will be saved into the
   * archive before closing the archive. Any subsequent method calls may throw exceptions, and so
   * the reference to the instance of this class should be discarded after calling this method.
   *
   * @throws PSDeployException If any error occurs.
   */
  public void close() throws PSDeployException {
    if (!m_archive.isClosed()) {
      if (m_archive.isWriting()) m_archive.storeArchiveManifest(m_archiveMan);
      m_archive.close();
    }
  }

  /**
   * Adds (or appends) a dependency along with related dependency files into the archive of this
   * object.
   *
   * @param dep The dependency object. It may not be <code>null</code>.
   * @param files An iterator over one or more <code>PSDependencyFile</code> objects. It may not be
   *     <code>null</code> or empty.
   * @throws IllegalArgumentException If any parameter is invalid.
   * @throws IllegalStateException if the archive is opened for read only
   * @throws PSDeployException If any error occurs while adding the files to the archive.
   */
  public void addFiles(PSDependency dep, Iterator<PSDependencyFile> files)
      throws PSDeployException {
    validateAddFilesArgs(dep, files);
    if (!m_archive.isWriting()) {
      throw new IllegalStateException("archive is not opened for writing");
    }

    var type = PSDependency.parseKey(dep.getKey())[0];
    var tmpName = resolveTempBaseName(dep, type);
    var tmpExt = resolveTempExtension(dep, type);

    var dupFiles = new ArrayList<PSDependencyFile>();
    var tmpFiles = new ArrayList<File>();

    try {
      // Adds to the archive first
      while (files.hasNext()) {
        storeDependencyFile(files.next(), dep, dupFiles, tmpFiles, tmpName, tmpExt, type);
      }

      // then update the manifest with the files actually stored for this dependency
      if (!dupFiles.isEmpty()) m_archiveMan.addFiles(dep, dupFiles.iterator());
    } catch (RuntimeException e) {
      throw new PSDeployException(
          DeploymentErrorCodes.ARCHIVE_WRITE_ERROR,
          new Object[] {m_archive.getArchiveRef().getPath(), e.getLocalizedMessage()});
    } finally {
      tmpFiles.forEach(File::delete);
    }
  }

  /** Validates the arguments supplied to {@link #addFiles(PSDependency, Iterator)}. */
  private static void validateAddFilesArgs(PSDependency dep, Iterator<PSDependencyFile> files) {
    if (dep == null || files == null || !files.hasNext()) {
      throw new IllegalArgumentException("dep and files may not be null or empty");
    }
  }

  /** Resolves the base name used when relocating generated dependency files. */
  private static String resolveTempBaseName(PSDependency dep, String type) {
    var tmpName =
        type.equals(PSAclDefDependencyHandler.DEPENDENCY_TYPE)
            ? dep.getParentDependency().getDisplayName()
            : dep.getDisplayName();
    return tmpName.replace(" ", "");
  }

  /** Resolves the extension used when relocating generated dependency files. */
  private static String resolveTempExtension(PSDependency dep, String type) {
    return switch (type) {
      case PSSupportFileDependencyHandler.DEPENDENCY_TYPE -> "";
      case PSAclDefDependencyHandler.DEPENDENCY_TYPE -> {
        var parentType = dep.getParentDependency().getObjectType();
        yield "." + lowerFirst(parentType) + "." + lowerFirst(type);
      }
      default -> "." + lowerFirst(type);
    };
  }

  private static String lowerFirst(String value) {
    return value.substring(0, 1).toLowerCase() + value.substring(1);
  }

  /**
   * Stores a single dependency file into the archive, relocating generated temporary files before
   * recording them in the manifest list.
   */
  private void storeDependencyFile(
      PSDependencyFile depFile,
      PSDependency dep,
      List<PSDependencyFile> dupFiles,
      List<File> tmpFiles,
      String tmpName,
      String tmpExt,
      String type) {
    var fileName = depFile.getFile().getName();
    log.debug("Dependency File Name: {}", fileName);

    // Generate meaningful, unique names for files with names created using temporary files
    // (design objects).
    if (isGeneratedDependencyFile(depFile.getFile(), fileName)) {
      depFile = relocateGeneratedDependencyFile(depFile, tmpFiles, tmpName, tmpExt, type);
    }

    if (!depFile.getFile().exists()) return;

    setArchiveLocation(depFile, dep, dupFiles);
    try {
      m_archive.storeFile(depFile.getFile(), getNormalizedArchivePath(depFile));
    } catch (PSDeployException e) {
      throw new RuntimeException(e);
    }
    dupFiles.add(depFile);
  }

  private static boolean isGeneratedDependencyFile(File file, String fileName) {
    return file.exists()
        && fileName.startsWith("dpl_")
        && (fileName.endsWith(".xml") || fileName.endsWith(".tmp"));
  }

  private static PSDependencyFile relocateGeneratedDependencyFile(
      PSDependencyFile depFile,
      List<File> tmpFiles,
      String tmpName,
      String tmpExt,
      String type) {
    try {
      File tmpDir = getOrCreateTempDir();
      var tmpFileName = resolveGeneratedFileName(tmpName, tmpExt, type, depFile.getType());
      var tmp = nextAvailableTempFile(tmpDir, tmpFileName, tmpName, tmpExt);
      log.debug("Adding file: {}", tmp.getAbsolutePath());
      tmpFiles.add(tmp);

      log.debug(
          "Copying file {} to temp file: {}",
          depFile.getFile().getAbsolutePath(),
          tmp.getAbsolutePath());
      Files.copy(depFile.getFile().toPath(), tmp.toPath(), StandardCopyOption.REPLACE_EXISTING);
      return new PSDependencyFile(depFile.getType(), tmp, depFile.getOriginalFile());
    } catch (IOException e) {
      throw new RuntimeException(e);
    }
  }

  private static File getOrCreateTempDir() throws IOException {
    if (ms_tmpDir == null) {
      var tmpFile = File.createTempFile("tmp", ".tmp");
      tmpFile.deleteOnExit();
      ms_tmpDir = tmpFile.getParentFile();
    }
    return ms_tmpDir;
  }

  private static String resolveGeneratedFileName(
      String tmpName, String tmpExt, String type, int depFileType) {
    if (type.equals(PSContentTypeDependencyHandler.DEPENDENCY_TYPE)) {
      return tmpName + '.' + ms_depFileTypeMap.get(depFileType) + tmpExt;
    }
    return tmpName + tmpExt;
  }

  private static File nextAvailableTempFile(
      File tmpDir, String tmpFileName, String tmpName, String tmpExt) {
    var tmp = new File(tmpDir, tmpFileName);
    log.debug("Created temp file: {} in {}", tmpFileName, tmpDir.getAbsolutePath());

    int i = 1;
    while (tmp.exists()) {
      log.debug("Creating temp file: {} count: {}", tmpName, i);
      tmp = new File(tmpDir, tmpName + '(' + i++ + ')' + tmpExt);
    }
    return tmp;
  }

  /**
   * Set the archive location for a given <code>PSDependencyFile</code> object according to a given
   * <code>PSDependency</code> and a list of <code>PSDependencyFile</code> objects. The path of the
   * archive location should be unique among the given list of <code>PSDependencyFile</code>
   * objects.
   *
   * @param depFile The dependency file, which will be set, assume it is not <code>null</code>.
   * @param dep The dependency object, assume it is not <code>null</code>.
   * @param depFiles A list of <code>PSDependencyFile</code> objects. Assume it is not <code>null
   *     </code>, but may be empty.
   */
  private void setArchiveLocation(
      PSDependencyFile depFile, PSDependency dep, List<PSDependencyFile> depFiles) {
    File location = new File(dep.getKey(), depFile.getFile().getName());
    while (!hasUniquePath(location, depFiles.iterator())) {
      String uniqueName = System.currentTimeMillis() + depFile.getFile().getName();
      location = new File(dep.getKey(), uniqueName);
    }

    depFile.setArchiveLocation(location);
  }

  /**
   * Determines if the location (as <code>File</code>) object has a unique location path amount a
   * list of <code>PSDependencyFile</code> objects.
   *
   * @param location The location object to be checked with. Assume it is not <code>null</code>
   * @param depFiles A list of <code>PSDependencyFile</code> objects.
   * @return <code>true</code> if the path of the <code>location</code> object is unique amount the
   *     list of <code>PSDependencyFile</code> objects; <code>false</code> otherwise.
   */
  private boolean hasUniquePath(File location, Iterator<PSDependencyFile> depFiles) {
    while (depFiles.hasNext()) {
      PSDependencyFile depFile = depFiles.next();
      if (location.getPath().equals(depFile.getArchiveLocation().getPath())) return false;
    }
    return true;
  }

  /**
   * Determines if the archive already contains a list of dependency files for a given dependency.
   *
   * @param dep The dependency object to be asked for. It may not be <code>null</code>.
   * @return <code>true</code> if current archive already contains a list of dependency files for
   *     the given dependency; <code>false</code> otherwise.
   * @throws IllegalArgumentException If <code>dep</code> is <code>null</code>
   * @throws PSDeployException if there are any errors.
   */
  public boolean hasDependencyFiles(PSDependency dep) throws PSDeployException {
    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    return m_archiveMan.hasDependencyFiles(dep);
  }

  /**
   * Adds (or append) a dependency along with related IDTypes into the archive of this object.
   *
   * @param dep The dependency object. It may not be <code>null</code>.
   * @param idTypes The IDTypes which relate to the given dependency object. It may not be <code>
   *     null</code>.
   * @throws IllegalArgumentException If any parameter is invalid.
   * @throws IllegalStateException If the archive used to construct this handler is not opened for
   *     writing, or if the <code>close()</code> method has been called
   */
  public void addIdTypes(PSDependency dep, PSApplicationIDTypes idTypes) {
    if (dep == null) throw new IllegalArgumentException("dep may not be null");
    if (idTypes == null) throw new IllegalArgumentException("idTypes may not be null");
    if (!m_archive.isWriting())
      throw new IllegalStateException("archive is not opened for writing");
    if (m_archive.isClosed()) throw new IllegalStateException("ArchiveHandler has been closed");

    m_archiveMan.addIdTypes(dep, idTypes);
  }

  /**
   * Get a list of dependency files for a given dependency.
   *
   * @param dep The dependency which relates to the list of dependency files. It may not be <code>
   *     null</code>.
   * @return an iterator over zero or more <code>PSDependencyFile</code> objects.
   * @throws IllegalArgumentException If <code>dep</code> is <code>null</code>
   * @throws PSDeployException if there are any errors.
   */
  public Iterator<PSDependencyFile> getFiles(PSDependency dep) throws PSDeployException {
    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    return m_archiveMan.getFiles(dep);
  }

  /**
   * Get the IDTypes for a given dependency.
   *
   * @param dep The related dependency object for the IDTypes. It may not be <code>null</code>.
   * @return The related IDTypes if the dependency exists in the current archive, and it contains
   *     the IDTypes, <code>null</code> otherwise.
   * @throws IllegalArgumentException If <code>dep</code> is <code>null</code>
   * @throws PSDeployException if there are any errors loading the id types.
   */
  public PSApplicationIDTypes getIdTypes(PSDependency dep) throws PSDeployException {
    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    return m_archiveMan.getIdTypes(dep);
  }

  /**
   * Adds (or append) a dependency along with a list of external databases referenced by this
   * dependency.
   *
   * @param dep The dependency for which the list is to be set. May not be <code>null</code>.
   * @param dbmsInfoList The list, may not be <code>null</code>, may be empty.
   * @throws IllegalStateException If the archive used to construct this handler is not opened for
   *     writing, or if the <code>close()</code> method has been called
   */
  public void addDbmsInfoList(PSDependency dep, List<PSDatasourceMap> dbmsInfoList) {
    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    if (!m_archive.isWriting())
      throw new IllegalStateException("archive is not opened for writing");

    if (m_archive.isClosed()) throw new IllegalStateException("ArchiveHandler has been closed");

    if (dbmsInfoList == null) throw new IllegalArgumentException("dbmsInfoList may not be null");

    m_archiveMan.addDbmsInfoList(dep, dbmsInfoList);
  }

  /**
   * Gets an input stream to the specified dependency file in the archive.
   *
   * @param file The dependency file object. Itself and its archive location (the return from <code>
   *     getArchiveLocation()</code>) may not be <code>null</code>.
   * @return the input stream, never <code>null</code>. Caller is responsible for closing the
   *     stream.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws IllegalStateException if {@link #close()} has been called or if the archive has been
   *     opened for writing.
   * @throws PSDeployException if an error occurs reading from the archive or if file is not found
   *     in archive.
   */
  public InputStream getFileData(PSDependencyFile file) throws PSDeployException {
    if (file == null || file.getArchiveLocation() == null)
      throw new IllegalArgumentException("file or its archive location may not be null");

    String archivePath = getNormalizedArchivePath(file);

    return m_archive.getFile(archivePath);
  }

  /**
   * Gets size of the specified dependency file in the archive.
   *
   * @param file The dependency file object. Itself and its archive location (the return from <code>
   *     getArchiveLocation()</code>) may not be <code>null</code>.
   * @return size. Caller is responsible for closing the stream.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws IllegalStateException if {@link #close()} has been called or if the archive has been
   *     opened for writing.
   * @throws PSDeployException if an error occurs reading from the archive or if file is not found
   *     in archive.
   */
  public int getFileSize(PSDependencyFile file) throws PSDeployException {
    if (file == null || file.getArchiveLocation() == null)
      throw new IllegalArgumentException("file or its archive location may not be null");

    String archivePath = getNormalizedArchivePath(file);

    return m_archive.getFileSize(archivePath);
  }

  /**
   * Gets the platform independent archive location of the supplied dependency file.
   *
   * @param file The dependency file, assumed not <code>null</code> and to have a non-<code>null
   *     </code>, non-empty archive location set.
   * @return The platform independent location, never <code>null</code> or empty.
   */
  private String getNormalizedArchivePath(PSDependencyFile file) {
    // make sure to store using "/" path separator, assumes that no
    // filenames contain a "\".
    return PSDeployComponentUtils.getNormalizedPath(file.getArchiveLocation().getPath());
  }

  /**
   * The <code>PSArchive</code> object, which is managed by the current object. Initialized by the
   * constructor. It will never be <code>null</code> after that.
   */
  private PSArchive m_archive;

  /**
   * The Manifest of the archive object. Initialized by the constructor. Never <code>null</code>
   * after that."
   */
  private PSArchiveManifest m_archiveMan;

  /** Temporary directory set and used in {@link #addFiles(PSDependency, Iterator)}. */
  private static File ms_tmpDir;

  /** Map of dependency file type to meaningful name. */
  private static Map<Integer, String> ms_depFileTypeMap = new HashMap<>();

  static {
    ms_depFileTypeMap.put(PSDependencyFile.TYPE_DBMS_SCHEMA, "schemaDef");
    ms_depFileTypeMap.put(PSDependencyFile.TYPE_ITEM_DEFINITION, "itemDef");
    ms_depFileTypeMap.put(PSDependencyFile.TYPE_NODE_DEFINITION, "nodeDef");
  }
}
