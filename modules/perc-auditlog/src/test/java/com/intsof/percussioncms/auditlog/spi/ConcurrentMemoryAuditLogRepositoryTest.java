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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.auditlog.AuditLogId;
import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.codes.AuthenticationErrorCodes;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class ConcurrentMemoryAuditLogRepositoryTest {

  @Test
  void saveAndFind() {
    ConcurrentMemoryAuditLogRepository repo = new ConcurrentMemoryAuditLogRepository();
    AuditLogId id = AuditLogId.of("11111111-1111-1111-1111-111111111111");
    AuditRecord rec =
        AuditRecord.builder()
            .logId(id)
            .eventTime(Instant.parse("2026-08-09T00:00:00Z"))
            .code(AuthenticationErrorCodes.LOGIN_SUCCESS)
            .outcome(AuditOutcome.SUCCESS)
            .userMessage("u")
            .logMessage("l")
            .formattedLine("[AUTH-1001]-[" + id.value() + "] l")
            .build();
    repo.save(rec);
    assertTrue(repo.find(id).isPresent());
    assertEquals(1, repo.size());
  }

  private static AuditRecord record(String idValue, Instant eventTime) {
    return AuditRecord.builder()
        .logId(AuditLogId.of(idValue))
        .eventTime(eventTime)
        .code(AuthenticationErrorCodes.LOGIN_SUCCESS)
        .outcome(AuditOutcome.SUCCESS)
        .userMessage("u")
        .logMessage("l")
        .formattedLine("[AUTH-1001]-[" + idValue + "] l")
        .build();
  }

  @Test
  void findAllIsDeterministicallyOrderedByEventTimeThenLogId() {
    // #9870: the ConcurrentHashMap backing store iterates in hash-bucket order, unrelated to
    // insertion order or event time, so findAll must impose a total order. Records are saved
    // in an order that is neither chronological nor logId order, with an eventTime tie that
    // only the logId tie-breaker can resolve.
    ConcurrentMemoryAuditLogRepository repo = new ConcurrentMemoryAuditLogRepository();
    Instant earlier = Instant.parse("2026-08-09T00:00:00Z");
    Instant later = Instant.parse("2026-08-09T00:01:00Z");
    repo.save(record("00000000-0000-0000-0000-000000000001", later));
    repo.save(record("ffffffff-ffff-ffff-ffff-ffffffffffff", earlier));
    repo.save(record("00000000-0000-0000-0000-000000000002", earlier));

    List<String> expected =
        List.of(
            "00000000-0000-0000-0000-000000000002",
            "ffffffff-ffff-ffff-ffff-ffffffffffff",
            "00000000-0000-0000-0000-000000000001");
    List<String> actual =
        repo.findAll().stream().map(r -> r.logId().value()).toList();
    assertEquals(expected, actual);
    // Repeated snapshots are stable: the order does not depend on map iteration.
    assertEquals(
        actual, repo.findAll().stream().map(r -> r.logId().value()).toList());
  }
}
