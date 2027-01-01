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
package com.intsof.percussioncms.auditlog.spi;

import com.intsof.percussioncms.auditlog.AuditLogId;
import com.intsof.percussioncms.auditlog.AuditRecord;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * Process-local durable structure used until a DB {@link AuditLogRepository} is wired (and useful in
 * unit tests). Not a substitute for {@code PSX_SYSTEM_AUDIT_LOG} in production multi-node installs.
 */
public final class ConcurrentMemoryAuditLogRepository implements AuditLogRepository {

  public static final ConcurrentMemoryAuditLogRepository INSTANCE =
      new ConcurrentMemoryAuditLogRepository();

  private final ConcurrentMap<String, AuditRecord> byId = new ConcurrentHashMap<>();

  public ConcurrentMemoryAuditLogRepository() {}

  @Override
  public void save(AuditRecord record) {
    Objects.requireNonNull(record, "record");
    byId.put(record.logId().value(), record);
  }

  public Optional<AuditRecord> find(AuditLogId id) {
    return Optional.ofNullable(byId.get(id.value()));
  }

  /**
   * Returns a snapshot of all records in a deterministic order: {@code eventTime} ascending,
   * then {@code logId} ascending as a tie-breaker. The backing {@link ConcurrentHashMap} iterates
   * in hash-bucket order, so an unsorted snapshot made multi-record assertions order-dependent
   * and flaky (#9870); sorting here removes that without changing any persisted state.
   */
  public List<AuditRecord> findAll() {
    List<AuditRecord> snapshot = new ArrayList<>(byId.values());
    snapshot.sort(
        Comparator.comparing(AuditRecord::eventTime)
            .thenComparing(record -> record.logId().value()));
    return snapshot;
  }

  public void clear() {
    byId.clear();
  }

  public int size() {
    return byId.size();
  }
}
