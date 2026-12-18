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

package com.percussion.services.pipeline.model;

import java.util.Objects;

/**
 * Application data encryptor policy on a pipeline IR document (APP-09 / §5.11, parent #1690).
 *
 * <p>Mirrors classic {@code PSDataEncryptor}: when {@code sslRequired} is true, execute requires a
 * secure (TLS) transport whose key size is at least {@code keyStrength} bits. Transport enforcement
 * fails closed (403) on execute.
 */
public class PipelineEncryptorIr {

  /** Classic {@code PSDataEncryptor.DEFAULT_KEY_STRENGTH}. */
  public static final int DEFAULT_KEY_STRENGTH = 40;

  private boolean sslRequired;
  private int keyStrength = DEFAULT_KEY_STRENGTH;

  public boolean isSslRequired() {
    return sslRequired;
  }

  public void setSslRequired(boolean sslRequired) {
    this.sslRequired = sslRequired;
  }

  public int getKeyStrength() {
    return keyStrength;
  }

  public void setKeyStrength(int keyStrength) {
    this.keyStrength = keyStrength;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineEncryptorIr that)) {
      return false;
    }
    return sslRequired == that.sslRequired && keyStrength == that.keyStrength;
  }

  @Override
  public int hashCode() {
    return Objects.hash(sslRequired, keyStrength);
  }
}
