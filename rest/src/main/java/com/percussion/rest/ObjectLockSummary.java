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

package com.percussion.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Multi-user lock summary on a catalog object.
 *
 * <p>Wire getters return plain types (not {@code Optional}) so Jackson/CXF JSON emits scalars
 * rather than Optional beans ({@code empty}/{@code present}). Matches {@link
 * com.percussion.rest.contenttypes.ContentType} getter style (issue #3430 / #3388).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement
@Schema(description = "Represents a multi-user lock on an object in the system.")
public class ObjectLockSummary {

  /** The session which has this object locked, never <code>null</code> or empty. */
  @Schema(description = "The session id of the user who has this object locked.")
  private String session;

  /** The user who has this object locked, never <code>null</code> or empty. */
  @Schema(description = "The username of the user that has the object locked, never null or empty")
  private String locker;

  /** The remaining lock time, always > 0. */
  @Schema(description = "The remaining lock time, always >0")
  private long remainingTime;

  @Schema(
      description =
          "The date and time that the API client last checked this lock.  Can be used for retries.")
  private String callerAccessTime;

  @Schema(
      description =
          "ISO-8601 timestamp (UTC) when this lock was acquired by the current locker. "
              + "Stamped by the server when the lock is granted (#8000). Null when the lock "
              + "predates this field or the timestamp is unavailable.")
  private String lockAcquiredTime;

  @Schema(
      description =
          "ISO-8601 timestamp (UTC) of the last save persisted while the lock was held. "
              + "Reserved for server population; currently unset (#8000) — clients track the "
              + "last save locally and must tolerate null.")
  private String lastSaveTime;

  /**
   * @return lock session id, or {@code null} if unset
   */
  public String getSession() {
    return session;
  }

  public void setSession(String session) {
    this.session = session;
  }

  /**
   * @return locker username, or {@code null} if unset
   */
  public String getLocker() {
    return locker;
  }

  public void setLocker(String locker) {
    this.locker = locker;
  }

  public long getRemainingTime() {
    return remainingTime;
  }

  public void setRemainingTime(long remainingTime) {
    this.remainingTime = remainingTime;
  }

  /**
   * @return last caller access time, or {@code null} if unset
   */
  public String getCallerAccessTime() {
    return callerAccessTime;
  }

  public void setCallerAccessTime(String callerAccessTime) {
    this.callerAccessTime = callerAccessTime;
  }

  /**
   * @return ISO-8601 lock acquisition timestamp, or {@code null} if unavailable
   */
  public String getLockAcquiredTime() {
    return lockAcquiredTime;
  }

  public void setLockAcquiredTime(String lockAcquiredTime) {
    this.lockAcquiredTime = lockAcquiredTime;
  }

  /**
   * @return ISO-8601 last-save timestamp, or {@code null} when unknown
   */
  public String getLastSaveTime() {
    return lastSaveTime;
  }

  public void setLastSaveTime(String lastSaveTime) {
    this.lastSaveTime = lastSaveTime;
  }

  public ObjectLockSummary() {}
}
