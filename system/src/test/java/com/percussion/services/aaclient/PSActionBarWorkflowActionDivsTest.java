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
package com.percussion.services.aaclient;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.percussion.xml.PSXmlDocumentBuilder;
import java.lang.reflect.Method;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * Characterization tests for {@link PSActionBar}'s workflow action div builders
 * (issue #8565). Pins the pre-refactor output so the cognitive-complexity
 * decomposition stays behavior-preserving.
 */
class PSActionBarWorkflowActionDivsTest {

    @Test
    void buildWorkflowActionDivsReturnsEmptyWhenNoActionLinks() throws Exception {
        Method method = PSActionBar.class.getDeclaredMethod("buildWorkflowActionDivs", Long.class);
        method.setAccessible(true);

        assertEquals("", method.invoke(new PSActionBar(), 123L));
    }

    @Test
    void checkoutActionRendersCheckinCheckoutHandler() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "checkout");
        PSXmlDocumentBuilder.addElement(doc, actionLink, "DisplayLabel", "Check Out");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 42L);

        assertEquals(
                "<div caption=\"Check Out\" onClick='PSCheckinCheckout(\"42\",true)' ></div>",
                builder.toString());
    }

    @Test
    void checkinActionRendersCheckinCheckoutHandler() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "checkin");
        PSXmlDocumentBuilder.addElement(doc, actionLink, "DisplayLabel", "Check In");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 42L);

        assertEquals(
                "<div caption=\"Check In\" onClick='PSCheckinCheckout(\"42\",false)' ></div>",
                builder.toString());
    }

    @Test
    void transitionActionRendersBuildWorkflowActionHandler() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "Approve");
        actionLink.setAttribute("isTransition", "yes");
        actionLink.setAttribute("commentRequired", "true");
        PSXmlDocumentBuilder.addElement(doc, actionLink, "DisplayLabel", "Approve");
        var transitionParam = PSXmlDocumentBuilder.addElement(doc, actionLink, "Param", "7");
        transitionParam.setAttribute("name", "sys_transitionid");
        var workflowParam = PSXmlDocumentBuilder.addElement(doc, actionLink, "Param", "approve");
        workflowParam.setAttribute("name", "sys_workflowaction");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 42L);

        assertEquals(
                "<div caption=\"Approve\" onClick='PSBuildWFAction(\"Approve\",\"true\",\"7\",\"approve\")' ></div>",
                builder.toString());
    }

    @Test
    void transitionActionDefaultsMissingCommentAndParams() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "Approve");
        actionLink.setAttribute("isTransition", "YES");
        PSXmlDocumentBuilder.addElement(doc, actionLink, "DisplayLabel", "Approve");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 42L);

        assertEquals(
                "<div caption=\"Approve\" onClick='PSBuildWFAction(\"Approve\",\"\",\"\",\"\")' ></div>",
                builder.toString());
    }

    @Test
    void actionNamesAndTransitionFlagAreCaseInsensitive() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "CHECKOUT");
        PSXmlDocumentBuilder.addElement(doc, actionLink, "DisplayLabel", "Check Out");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 7L);

        assertEquals(
                "<div caption=\"Check Out\" onClick='PSCheckinCheckout(\"7\",true)' ></div>",
                builder.toString());
    }

    @Test
    void checkoutTakesPrecedenceOverTransitionFlag() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "checkin");
        actionLink.setAttribute("isTransition", "yes");
        PSXmlDocumentBuilder.addElement(doc, actionLink, "DisplayLabel", "Check In");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 7L);

        assertEquals(
                "<div caption=\"Check In\" onClick='PSCheckinCheckout(\"7\",false)' ></div>",
                builder.toString());
    }

    @Test
    void unmatchedActionAppendsNothing() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "Edit");
        actionLink.setAttribute("isTransition", "no");
        PSXmlDocumentBuilder.addElement(doc, actionLink, "DisplayLabel", "Edit");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 42L);

        assertEquals("", builder.toString());
    }

    @Test
    void missingDisplayLabelRendersEmptyCaption() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        actionLink.setAttribute("name", "checkout");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, actionLink, 42L);

        assertEquals(
                "<div caption=\"\" onClick='PSCheckinCheckout(\"42\",true)' ></div>",
                builder.toString());
    }

    @Test
    void extractTransitionParamsIsCaseInsensitiveAndIgnoresUnknownParams() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        var ignored = PSXmlDocumentBuilder.addElement(doc, actionLink, "Param", "ignored");
        ignored.setAttribute("name", "other");
        var transitionParam = PSXmlDocumentBuilder.addElement(doc, actionLink, "Param", "9");
        transitionParam.setAttribute("name", "SYS_TRANSITIONID");
        var workflowParam = PSXmlDocumentBuilder.addElement(doc, actionLink, "Param", "publish");
        workflowParam.setAttribute("name", "SYS_WORKFLOWACTION");

        assertArrayEquals(
                new String[] {"9", "publish"}, PSActionBar.extractTransitionParams(actionLink));
    }

    @Test
    void extractTransitionParamsDefaultsToEmptyStrings() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var actionLink = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");

        assertArrayEquals(
                new String[] {"", ""}, PSActionBar.extractTransitionParams(actionLink));
    }

    @Test
    void appendWorkflowHelpersComposeMultipleActionLinks() {
        var doc = PSXmlDocumentBuilder.createXmlDocument();
        var checkout = PSXmlDocumentBuilder.createRoot(doc, "ActionLink");
        checkout.setAttribute("name", "checkout");
        PSXmlDocumentBuilder.addElement(doc, checkout, "DisplayLabel", "Check Out");
        Element checkin = doc.createElement("ActionLink");
        checkin.setAttribute("name", "checkin");
        PSXmlDocumentBuilder.addElement(doc, checkin, "DisplayLabel", "Check In");

        var builder = new StringBuilder();
        PSActionBar.appendActionLinkDiv(builder, checkout, 5L);
        PSActionBar.appendActionLinkDiv(builder, checkin, 5L);

        assertEquals(
                "<div caption=\"Check Out\" onClick='PSCheckinCheckout(\"5\",true)' ></div>"
                        + "<div caption=\"Check In\" onClick='PSCheckinCheckout(\"5\",false)' ></div>",
                builder.toString());
    }
}
