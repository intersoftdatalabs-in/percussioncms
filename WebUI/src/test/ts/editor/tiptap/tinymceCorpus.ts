/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * TinyMCE 6.8.6 output corpus for the TipTap spike round-trip test (#5650).
 *
 * <p>Each entry is representative stored HTML the React editor host persists
 * today (paragraphs, headings, inline marks, lists, links, images, quotes,
 * code, rules, tables, alignment, entities, TinyMCE bookkeeping attributes).
 * The round-trip test asserts parsing through the spike TipTap schema and
 * re-serializing yields the same normalized document: no content drift.</p>
 *
 * <p>Deliberately excluded: ordered-list {@code start} offsets and
 * script/event markup (still rejected by {@code htmlField.ts}, never
 * normalized). Percussion plugin markers (inline slot attributes, the
 * global-variable marker, the more-link marker) are covered since the
 * plugin rewrite (#5652); styled {@code <span>} runs, font colors, and
 * anchor-only {@code <a name>} bookmarks are covered since #8397.</p>
 */

export interface TinymceCorpusEntry {
  /** Short label used as the Vitest case name. */
  name: string;
  /** Stored HTML as TinyMCE 6.8.6 serializes it. */
  tinymce: string;
}

export const TINYMCE_CORPUS: readonly TinymceCorpusEntry[] = [
  { name: "paragraph", tinymce: "<p>Hello world</p>" },
  { name: "multiple paragraphs", tinymce: "<p>One</p><p>Two</p><p>Three</p>" },
  {
    name: "inline marks",
    tinymce:
      "<p><strong>Bold</strong> <em>italic</em> <u>underline</u> <s>strike</s> plain</p>",
  },
  {
    name: "legacy tag aliases",
    tinymce: "<p><b>B</b> <i>I</i> <strike>S</strike></p>",
  },
  { name: "nested inline aliases", tinymce: "<p><b>Bold <i>both</i></b></p>" },
  { name: "headings", tinymce: "<h1>Title</h1><h2>Section</h2><h3>Detail</h3>" },
  {
    name: "bullet and ordered lists",
    tinymce:
      "<ul><li>One</li><li>Two</li></ul><ol><li>First</li><li>Second</li></ol>",
  },
  {
    name: "nested list",
    tinymce:
      "<ul><li>One<ul><li>Nested</li><li>Deeper</li></ul></li><li>Two</li></ul>",
  },
  {
    name: "link",
    tinymce: '<p>See <a href="https://example.com/page">Example</a> now.</p>',
  },
  {
    name: "link with target",
    tinymce:
      '<p><a href="https://example.com" target="_blank" rel="noopener">New tab</a></p>',
  },
  {
    // Linked inline code (#7681): TinyMCE allowed a link on a code run
    // (anchor outside the code element). The stacked-marks port keeps the
    // same nesting, so the stored form round-trips with zero drift.
    name: "linked inline code",
    tinymce:
      '<p>See <a href="https://example.com/code"><code>npm run test</code></a> now.</p>',
  },
  {
    // Bold on a code run (#7681): same stacking proof for a second mark.
    name: "inline code mixed with bold",
    tinymce:
      "<p><strong><code>both</code></strong> and <code>plain</code></p>",
  },
  {
    name: "image",
    tinymce:
      '<p><img src="https://example.com/i.png" alt="A picture"></p>',
  },
  {
    name: "blockquote",
    tinymce: "<blockquote><p>Quoted text</p></blockquote>",
  },
  {
    name: "inline code and code block",
    tinymce: "<p>Run <code>npm test</code> first.</p><pre>const a = 1;</pre>",
  },
  {
    name: "horizontal rule",
    tinymce: "<p>Before</p><hr><p>After</p>",
  },
  {
    name: "table",
    tinymce:
      "<table><thead><tr><th>Name</th><th>Value</th></tr></thead>" +
      "<tbody><tr><td>Alpha</td><td>1</td></tr><tr><td>Beta</td><td>2</td></tr></tbody></table>",
  },
  {
    name: "table with caption",
    tinymce:
      "<table><caption>Quarterly results</caption>" +
      "<thead><tr><th>Name</th><th>Value</th></tr></thead>" +
      "<tbody><tr><td>Alpha</td><td>1</td></tr></tbody></table>",
  },
  {
    name: "table with header scope and summary",
    tinymce:
      '<table aria-label="Sales by quarter">' +
      '<thead><tr><th scope="col">Name</th><th scope="col">Value</th></tr></thead>' +
      '<tbody><tr><th scope="row">Alpha</th><td>1</td></tr></tbody></table>',
  },
  {
    name: "legacy presentational table attributes",
    tinymce:
      '<table border="1" cellpadding="2" cellspacing="0"><tr><td>Cell</td></tr></table>',
  },
  {
    name: "text alignment",
    tinymce:
      '<p style="text-align: center;">Center</p>' +
      '<h2 style="text-align: right;">Right</h2>' +
      "<p>Left</p>",
  },
  {
    name: "entities",
    tinymce: "<p>Fish &amp; chips &lt;3 &quot;yum&quot;</p>",
  },
  {
    name: "non-breaking space",
    tinymce: "<p>Hello&nbsp;world</p>",
  },
  { name: "line break", tinymce: "<p>One<br>Two</p>" },
  {
    name: "TinyMCE bookkeeping attributes",
    tinymce:
      '<p data-mce-bogus="all">Kept</p>' +
      '<p><a href="https://example.com" data-mce-href="https://example.com">Link</a></p>',
  },
  {
    name: "bare div wrapper",
    tinymce: "<div><p>Wrapped</p><p>Twice</p></div>",
  },
  {
    name: "bare span run",
    tinymce: "<p>Hello <span>world</span></p>",
  },
  {
    name: "empty paragraph forms",
    tinymce: "<p>Text</p><p><br></p><p>More</p>",
  },
  {
    name: "mixed article",
    tinymce:
      "<h1>News</h1><p>By <strong>Ed</strong> on <em>Monday</em>.</p>" +
      "<ul><li><a href=\"https://example.com/a\">Item one</a></li><li>Item two</li></ul>" +
      "<blockquote><p>Notable.</p></blockquote><p>End.</p>",
  },
  {
    name: "inline link with CMS slot attributes",
    tinymce:
      '<p>See <a href="/Rhythmyx/Sites/Enterprise/about.html" title="About" rxinlineslot="103" ' +
      'inlinetype="rxhyperlink" sys_dependentid="101" sys_dependentvariantid="201" ' +
      'rxselectedtext="About us">About us</a> now.</p>',
  },
  {
    name: "inline template with CMS slot attributes",
    tinymce:
      '<p>Promo: <a href="/Rhythmyx/Assets/img/banner.html" rxinlineslot="105" ' +
      'inlinetype="rxvariant" sys_dependentid="102" sys_dependentvariantid="202" ' +
      'rxselectedtext="Promo">Promo</a>.</p>',
  },
  {
    name: "inline image with CMS slot attributes",
    tinymce:
      '<p><img src="/Rhythmyx/Assets/img/photo.jpg" alt="Team photo" title="Team" ' +
      'width="320" height="200" rxinlineslot="104" inlinetype="rximage" ' +
      'sys_dependentid="103" sys_dependentvariantid="203"></p>',
  },
  {
    name: "global variable marker",
    tinymce:
      '<p>Welcome to <span class="perc-global-variable-marker" ' +
      'title="company_name">Acme</span>!</p>',
  },
  {
    name: "more link marker",
    tinymce: "<p>Teaser</p><p><span class=\"perc-blog-more-link\"></span></p><p>Rest</p>",
  },
  {
    name: "self-closed more link marker from disk",
    tinymce: '<p>Teaser<span class="perc-blog-more-link"/></p><p>Rest</p>',
  },
  {
    name: "self-closed more link marker with trailing text",
    tinymce: '<p>Teaser<span class="perc-blog-more-link"/> continued</p>',
  },
  {
    // Text color run (#8397): TinyMCE font-color output is a styled span.
    name: "styled span text color",
    tinymce: '<p>See <span style="color: rgb(255, 0, 0);">red</span> now.</p>',
  },
  {
    // Highlight run (#8397): background color on the same span form.
    name: "styled span highlight color",
    tinymce:
      '<p>See <span style="background-color: rgb(255, 255, 0);">marked</span> now.</p>',
  },
  {
    // Combined span styling (#8397): color + highlight + class + font
    // properties survive as one span (the unified textStyle mark). The
    // weight is 400 (not bold) because a bold weight also gains the bold
    // mark's <strong> wrapper — covered by a dedicated unit test instead.
    name: "styled span combined styling",
    tinymce:
      '<p><span class="callout" style="color: #333333; background-color: rgb(255, 255, 224); ' +
      'font-family: Arial, sans-serif; font-size: 14px; font-weight: 400;">Styled</span> run.</p>',
  },
  {
    // Named-color span (#8397): the sanitizer keeps named colors verbatim.
    name: "styled span named color",
    tinymce: '<p><span style="color: red;">Named</span></p>',
  },
  {
    // Quoted multi-word font family (#8397): TinyMCE/browser serialization
    // quotes it; the sanitizer keeps it (re-emitted double-quoted).
    name: "styled span quoted font family",
    tinymce:
      '<p><span style="font-family: \'Times New Roman\', serif;">Classics</span></p>',
  },
  {
    // Empty bookmark anchor (#8397): <a name> with no href and no content.
    name: "empty bookmark anchor",
    tinymce: '<p>Top <a name="section-1" id="section-1"></a>Middle</p>',
  },
  {
    // Bookmark wrapping its label text (#8397).
    name: "bookmark anchor with text",
    tinymce: '<p><a name="top" id="top">Back to top</a> of page.</p>',
  },
  {
    // HTML5 id-only bookmark (#8397): no name attribute.
    name: "id-only bookmark anchor",
    tinymce: '<p>Jump to <a id="details">details</a> below.</p>',
  },
  {
    // Real fragment link carrying a bookmark name (#8397): stays on the
    // link mark, name/id preserved alongside href.
    name: "fragment link with bookmark name",
    tinymce: '<p><a href="#details" name="details" id="details">Details</a></p>',
  },
];
