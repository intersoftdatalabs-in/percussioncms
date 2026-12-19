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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.PipelineNotifierDelivery;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import com.percussion.services.pipeline.model.PipelineRecipientIr;
import com.percussion.services.pipeline.notify.IPSPipelineMailSender;
import com.percussion.services.pipeline.notify.PSPipelineNotifierDispatcher;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Notifier runtime delivery (#8550, parent #1690 §5.11): fake mail sender records sends; dispatch
 * never throws and always returns a structured delivery.
 */
@DisplayName("Pipeline notifier dispatcher")
class PSPipelineNotifierDispatcherTest {

  private static final class RecordingSender implements IPSPipelineMailSender {
    final List<List<String>> sends = new ArrayList<>();
    final List<String> subjects = new ArrayList<>();
    final List<String> bodies = new ArrayList<>();
    String failure;

    @Override
    public void send(String server, String from, List<String> recipients, String subject, String body)
        throws Exception {
      if (failure != null) {
        throw new Exception(failure);
      }
      sends.add(new ArrayList<>(recipients));
      subjects.add(subject);
      bodies.add(body);
    }
  }

  private PipelineNotifierIr notifier(String server, String... recipients) {
    PipelineNotifierIr ir = new PipelineNotifierIr();
    ir.setServer(server);
    ir.setFrom("pipe@example.test");
    List<PipelineRecipientIr> list = new ArrayList<>();
    for (String name : recipients) {
      PipelineRecipientIr r = new PipelineRecipientIr();
      r.setName(name);
      list.add(r);
    }
    ir.setRecipients(list);
    return ir;
  }

  @Test
  @DisplayName("configured notifier sends to send-enabled valid recipients only")
  void dispatch_sendsToEnabledValidRecipients() {
    RecordingSender sender = new RecordingSender();
    PSPipelineNotifierDispatcher dispatcher = new PSPipelineNotifierDispatcher(sender);
    PipelineNotifierIr ir = notifier("smtp.example.test", "ops@example.test", "not an address");
    PipelineRecipientIr disabled = new PipelineRecipientIr();
    disabled.setName("off@example.test");
    disabled.setSendEnabled(false);
    ir.getRecipients().add(disabled);

    PipelineNotifierDelivery delivery =
        dispatcher.dispatch(ir, "myApp", "items", "query", "execute failed", "boom");

    assertEquals(PipelineNotifierDelivery.STATUS_SENT, delivery.status());
    assertEquals(1, delivery.recipientCount());
    assertEquals(List.of("ops@example.test"), sender.sends.get(0));
    assertEquals("myApp", delivery.appName());
    assertEquals("items", delivery.resourceName());
  }

  @Test
  @DisplayName("unconfigured or recipient-less notifier skips without sending")
  void dispatch_skipsWhenUnconfigured() {
    RecordingSender sender = new RecordingSender();
    PSPipelineNotifierDispatcher dispatcher = new PSPipelineNotifierDispatcher(sender);

    assertEquals(
        PipelineNotifierDelivery.STATUS_SKIPPED,
        dispatcher.dispatch(null, "a", "r", "query", "execute failed", "x").status());
    assertEquals(
        PipelineNotifierDelivery.STATUS_SKIPPED,
        dispatcher.dispatch(notifier(""), "a", "r", "query", "execute failed", "x").status());
    assertEquals(
        PipelineNotifierDelivery.STATUS_SKIPPED,
        dispatcher.dispatch(notifier("smtp.example.test"), "a", "r", "query", "e", "x").status());
    assertTrue(sender.sends.isEmpty());
  }

  @Test
  @DisplayName("transport failure becomes structured failed delivery (never throws)")
  void dispatch_transportFailureIsStructured() {
    RecordingSender sender = new RecordingSender();
    sender.failure = "connect refused\nsecond line";
    PSPipelineNotifierDispatcher dispatcher = new PSPipelineNotifierDispatcher(sender);

    PipelineNotifierDelivery delivery =
        dispatcher.dispatchTest(notifier("127.0.0.1", "ops@example.test"), "myApp");

    assertEquals(PipelineNotifierDelivery.STATUS_FAILED, delivery.status());
    assertEquals(1, delivery.recipientCount());
    assertTrue(delivery.reason().contains("connect refused"));
    assertTrue(!delivery.reason().contains("\n"), delivery.reason());
  }

  @Test
  @DisplayName("subject/body carry app/resource/event and strip CR/LF injection")
  void subjectBody_sanitized() {
    RecordingSender sender = new RecordingSender();
    PSPipelineNotifierDispatcher dispatcher = new PSPipelineNotifierDispatcher(sender);
    PipelineNotifierIr ir = notifier("smtp.example.test", "ops@example.test");
    ir.setServer("smtp.example.test");

    dispatcher.dispatch(ir, "my\r\nApp", "res", "query", "execute failed", "bad\nvalue");

    assertEquals(1, sender.subjects.size());
    String subject = sender.subjects.get(0);
    assertTrue(!subject.contains("\r") && !subject.contains("\n"), subject);
    String body = sender.bodies.get(0);
    assertTrue(body.contains("execute failed"), body);
    assertTrue(body.contains("bad value"), body);
  }
}
