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

/**
 * Shared Design SPA CM1 page-template XML fixture for unit tests
 * (issue #8395).
 */
export const SAMPLE_TEMPLATE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Template>
  <id>1-101-7</id>
  <name>sample.layout</name>
  <label>Sample Layout</label>
  <description>Sample page template</description>
  <theme>perc-default</theme>
  <cssOverride>.sample { color: red; }</cssOverride>
  <cssRegion>$perc_cssRegion</cssRegion>
  <htmlHeader>&lt;meta name="x" content="keep"&gt;</htmlHeader>
  <bodyMarkup>&lt;div id="container"&gt;&lt;/div&gt;</bodyMarkup>
  <additionalHeadContent>preserved-head</additionalHeadContent>
  <regionTree>
    <regionWidgetAssociations>
      <regionWidget>
        <regionId>content</regionId>
        <widgetItems>
          <widgetItem>
            <cssProperties>
              <property><name>bg</name><value>"#fff"</value></property>
            </cssProperties>
            <definitionId>percWidgetOne</definitionId>
            <description>Primary widget</description>
            <id>957627309</id>
            <name>Hero</name>
            <properties>
              <property><name>title</name><value>{"text":"Hello"}</value></property>
              <property><name>count</name><value>3</value></property>
            </properties>
          </widgetItem>
          <widgetItem>
            <cssProperties />
            <definitionId>percWidgetTwo</definitionId>
            <description />
            <id>957627310</id>
            <name>Sidebar</name>
            <properties />
          </widgetItem>
        </widgetItems>
      </regionWidget>
    </regionWidgetAssociations>
    <rootRegion>
      <regionId>percRoot</regionId>
      <children>
        <code><templateCode>#perc_templateHeader()</templateCode></code>
        <region>
          <regionId>container</regionId>
          <startTag>&lt;div id="container"&gt;</startTag>
          <children>
            <region>
              <regionId>content</regionId>
              <startTag>&lt;div id="content"&gt;</startTag>
              <children>
                <code><templateCode>#region("content","","","","")</templateCode></code>
              </children>
              <cssClass>content-class</cssClass>
              <endTag>&lt;/div&gt;</endTag>
            </region>
          </children>
          <cssClass>container-class</cssClass>
          <endTag>&lt;/div&gt;</endTag>
        </region>
        <code><templateCode>#perc_templateFooter()</templateCode></code>
      </children>
    </rootRegion>
  </regionTree>
</Template>`;

/**
 * Parser-shaped variant (#8964 round 2): mirrors {@code PSRegionParser} +
 * {@code Region.html} output, where a region's {@code startTag} holds ONLY
 * its own tag and the orientation docker ({@code <div class="perc-vertical">})
 * is the parent's first code child, with the docker close as a trailing code
 * child. Splitting {@code content} horizontally must rewrite THAT code
 * child's docker — injecting into {@code container}'s startTag leaves the
 * saved template stacked.
 */
export const SAMPLE_TEMPLATE_WITH_DOCKER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Template>
  <id>1-101-7</id>
  <name>sample-docker.layout</name>
  <label>Sample Docker Layout</label>
  <description>Sample page template with parser docker code child</description>
  <theme>perc-default</theme>
  <cssOverride>.sample { color: red; }</cssOverride>
  <cssRegion>$perc_cssRegion</cssRegion>
  <htmlHeader>&lt;meta name="x" content="keep"&gt;</htmlHeader>
  <bodyMarkup>&lt;div id="container"&gt;&lt;/div&gt;</bodyMarkup>
  <additionalHeadContent>preserved-head</additionalHeadContent>
  <regionTree>
    <regionWidgetAssociations>
      <regionWidget>
        <regionId>content</regionId>
        <widgetItems>
          <widgetItem>
            <cssProperties />
            <definitionId>percWidgetOne</definitionId>
            <description>Primary widget</description>
            <id>957627309</id>
            <name>Hero</name>
            <properties />
          </widgetItem>
        </widgetItems>
      </regionWidget>
    </regionWidgetAssociations>
    <rootRegion>
      <regionId>percRoot</regionId>
      <children>
        <code><templateCode>#perc_templateHeader()</templateCode></code>
        <region>
          <regionId>container</regionId>
          <startTag>&lt;div class="perc-region" id="container"&gt;</startTag>
          <children>
            <code><templateCode>&lt;div class="perc-vertical"&gt;</templateCode></code>
            <region>
              <regionId>content</regionId>
              <startTag>&lt;div class="perc-region" id="content"&gt;</startTag>
              <children>
                <code><templateCode>&lt;div class="perc-vertical"&gt;</templateCode></code>
                <code><templateCode>#region("content","","","","")</templateCode></code>
                <code><templateCode>&lt;/div&gt;</templateCode></code>
              </children>
              <cssClass>content-class</cssClass>
              <endTag>&lt;/div&gt;</endTag>
            </region>
            <code><templateCode>&lt;/div&gt;</templateCode></code>
          </children>
          <cssClass>container-class</cssClass>
          <endTag>&lt;/div&gt;</endTag>
        </region>
        <code><templateCode>#perc_templateFooter()</templateCode></code>
      </children>
    </rootRegion>
  </regionTree>
</Template>`;
