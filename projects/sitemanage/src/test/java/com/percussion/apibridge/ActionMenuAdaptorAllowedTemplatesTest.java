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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.intsof.percussioncms.auditlog.codes.WebserviceErrorCodes;
import com.percussion.cms.objectstore.PSAction;
import com.percussion.rest.actions.ActionMenu;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.menus.PSActionMenu;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.ui.IPSUiDesignWs;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiFunction;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.LoggerContext;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Configuration;
import org.apache.logging.log4j.core.config.LoggerConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * {@link ActionMenuAdaptor#findAllowedTemplates} for an unknown content id must stay quiet
 * (#9755): the endpoint contract is HTTP 200 with an empty list, so the routine unknown-id
 * failure logs at DEBUG (no server.log ERROR noise) while unexpected failures keep the ERROR
 * log. The returned list is the behavioral assertion; the log level is incidental.
 */
@Tag("UnitTest")
class ActionMenuAdaptorAllowedTemplatesTest {

  private CapturingAppender logAppender;
  private LoggerConfig loggerConfig;
  private Configuration loggerConfiguration;

  @BeforeEach
  void setUp() {
    LoggerContext context = (LoggerContext) LogManager.getContext(false);
    loggerConfiguration = context.getConfiguration();
    loggerConfig = loggerConfiguration.getLoggerConfig(LogManager.ROOT_LOGGER_NAME);
    logAppender = new CapturingAppender("ActionMenuAdaptorAllowedTemplatesTest-list");
    logAppender.start();
    loggerConfiguration.addAppender(logAppender);
    loggerConfig.addAppender(
        logAppender, Level.DEBUG, (org.apache.logging.log4j.core.Filter) null);
    context.updateLoggers();
  }

  @AfterEach
  void tearDown() {
    ActionMenuAdaptor.clearRequestHibernateIndex();
    if (loggerConfig != null && logAppender != null) {
      loggerConfig.removeAppender(logAppender.getName());
      LoggerContext context = (LoggerContext) LogManager.getContext(false);
      if (loggerConfiguration != null) {
        loggerConfiguration.getRootLogger().removeAppender(logAppender.getName());
      }
      context.updateLoggers();
      logAppender.stop();
      logAppender.clear();
    }
  }

  private static ActionMenuAdaptor adaptor(
      BiFunction<Integer, Boolean, List<PSActionMenu>> templateMenusSupplier) {
    return new ActionMenuAdaptor(
        mock(IPSUiDesignWs.class),
        () -> true,
        () -> List.of(),
        ActionMenuAdaptor.DEFAULT_UI_CONTEXTS_CACHE_TTL_MILLIS,
        () -> null,
        () -> List.of(),
        () -> -1,
        () -> List.of(),
        id -> null,
        id -> Set.of(),
        templateMenusSupplier);
  }

  private boolean hasErrorMatching(String fragment) {
    return logAppender.getEvents().stream()
        .anyMatch(
            event ->
                event.getLevel() == Level.ERROR
                    && event.getMessage().getFormattedMessage().contains(fragment));
  }

  @Test
  void unknownContentId_noSuchElementYieldsEmptyWithoutErrorLog() {
    // Production shape: the template helper's content-type lookup returns an empty set for an
    // unknown id and the empty-set iterator throws NoSuchElementException (null message).
    ActionMenuAdaptor adaptor =
        adaptor(
            (contentId, isAA) -> {
              throw new NoSuchElementException();
            });

    List<ActionMenu> out = adaptor.findAllowedTemplates(42, false);

    assertTrue(out.isEmpty(), "unknown contentId must yield an empty allowed-template list");
    assertTrue(
        !hasErrorMatching("Error finding allowed templates"),
        "unknown contentId must not log 'Error finding allowed templates' at ERROR");
  }

  @Test
  void unknownContentId_objectNotFoundYieldsEmptyWithoutErrorLog() {
    ActionMenuAdaptor adaptor =
        adaptor(
            (contentId, isAA) -> {
              throw new PSErrorException(
                  WebserviceErrorCodes.OBJECT_NOT_FOUND.numericCode(),
                  "PSComponentSummary for id 42 does not exist",
                  "loader");
            });

    List<ActionMenu> out = adaptor.findAllowedTemplates(42, true);

    assertTrue(out.isEmpty(), "unknown contentId must yield an empty allowed-template list");
    assertTrue(
        !hasErrorMatching("Error finding allowed templates"),
        "OBJECT_NOT_FOUND must not log 'Error finding allowed templates' at ERROR");
  }

  @Test
  void unknownContentId_notFoundExceptionYieldsEmptyWithoutErrorLog() {
    ActionMenuAdaptor adaptor =
        adaptor(
            (contentId, isAA) -> {
              throw new PSNotFoundException("42", PSTypeEnum.ITEM);
            });

    List<ActionMenu> out = adaptor.findAllowedTemplates(42, false);

    assertTrue(out.isEmpty(), "unknown contentId must yield an empty allowed-template list");
    assertTrue(
        !hasErrorMatching("Error finding allowed templates"),
        "PSNotFoundException must not log 'Error finding allowed templates' at ERROR");
  }

  @Test
  void unexpectedFailure_stillYieldsEmptyButKeepsErrorLog() {
    ActionMenuAdaptor adaptor =
        adaptor(
            (contentId, isAA) -> {
              throw new IllegalStateException("database unavailable");
            });

    List<ActionMenu> out = adaptor.findAllowedTemplates(42, false);

    assertTrue(out.isEmpty(), "unexpected failure still returns an empty list");
    assertTrue(
        hasErrorMatching("Error finding allowed templates"),
        "unexpected failures must keep the ERROR log");
  }

  @Test
  void knownContentId_returnsConvertedTemplateMenus() {
    AtomicInteger seenId = new AtomicInteger();
    ActionMenuAdaptor adaptor =
        adaptor(
            (contentId, isAA) -> {
              seenId.set(contentId);
              return List.of(
                  new PSActionMenu(
                      "rffSnTitleLink",
                      "Title Link",
                      PSAction.TYPE_MENUITEM,
                      "edit.html",
                      PSAction.HANDLER_SERVER,
                      0));
            });

    List<ActionMenu> out = adaptor.findAllowedTemplates(42, false);

    assertEquals(42, seenId.get());
    assertEquals(1, out.size());
    assertEquals("rffSnTitleLink", out.get(0).getName());
  }

  @Test
  void nonPositiveIds_skipTemplateLookup() {
    AtomicInteger calls = new AtomicInteger();
    ActionMenuAdaptor adaptor =
        adaptor(
            (contentId, isAA) -> {
              calls.incrementAndGet();
              return List.of();
            });

    assertTrue(adaptor.findAllowedTemplates(null, false).isEmpty());
    assertTrue(adaptor.findAllowedTemplates(0, true).isEmpty());
    assertTrue(adaptor.findAllowedTemplates(-1, false).isEmpty());
    assertEquals(0, calls.get(), "non-positive ids must not hit the template helper");
  }

  @Test
  void classifierUnwrapsCauseChain() {
    RuntimeException wrapped =
        new RuntimeException("outer", new PSNotFoundException("42", PSTypeEnum.ITEM));
    assertTrue(ActionMenuAdaptor.isUnknownContentIdFailure(wrapped));
    assertTrue(
        ActionMenuAdaptor.isUnknownContentIdFailure(
            new RuntimeException("PSComponentSummary for id 42 does not exist")));
    assertTrue(
        !ActionMenuAdaptor.isUnknownContentIdFailure(new RuntimeException("database unavailable")));
    // Unrelated not-found errors must not be downgraded to a routine unknown-id miss.
    assertTrue(
        !ActionMenuAdaptor.isUnknownContentIdFailure(
            new RuntimeException("Table RXPAGE does not exist")));
  }

  /**
   * Minimal log4j2 appender capturing events in memory (sitemanage has no log4j-core-test
   * dependency; same pattern as PSSiteTemplateServiceUnknownSiteTest).
   */
  static final class CapturingAppender extends AbstractAppender {
    private final List<LogEvent> events = new ArrayList<>();

    CapturingAppender(String name) {
      super(name, null, null, true);
    }

    @Override
    public void append(LogEvent event) {
      synchronized (events) {
        events.add(event.toImmutable());
      }
    }

    List<LogEvent> getEvents() {
      synchronized (events) {
        return new ArrayList<>(events);
      }
    }

    void clear() {
      synchronized (events) {
        events.clear();
      }
    }
  }
}
