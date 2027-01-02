# Pre-push local code review — issue #9914

Static gate: `mkd-code-review analyze --pack percussion --format markdown
--gate advisory --git-base origin/main --machine-only` (final tip; LLM
stage skipped by `--machine-only`, no Ollama). Result: approve, 0 blocking
bugs, 0 in-diff findings (1 preexisting suggestion on
`describeFormatButton` complexity, out of scope).

LLM review: `codex review --base origin/main` round 1 reported seven [P2]
in-diff correctness findings; all seven were fixed with regression tests
(leaf-host refusal, deepest-item resolution, sibling-group nesting,
trailing-sibling lift, mixed list/block selections, code-block paragraph
boundaries, full-range inline-code guard) — Vitest RichText 172/172 at
that point. Codex round 2 then hit its usage limit, so the `agy`
(`gemini-helium-low`, plan mode) fallback ran on the fixed diff: no
[BLOCK] findings; its one non-blocking caret-remap nit was also fixed
with a test (173/173). Sanitized reports follow.

## Erlang static gate (final tip)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/RichTextToolbar.tsx:181 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `describeFormatButton` cognitive=3 (max 20), cyclomatic=32 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review round 1 — codex (all [P2]s fixed with tests)

Both affected Vitest files pass (165 tests), but targeted DOM reproductions confirm formatting persistence failures, incorrect list transformations, and lost block boundaries. These behavioral defects need correction before merging.

Full review comments:

- [P2] Persist formatting applied to the region host — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-s6-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1818-1822
  When the editable region itself is a paragraph or heading, this branch applies alignment to the host rather than its contents. However, `overlayFields.ts` saves only `el.innerHTML`, so the style never enters the saved value or dirty-field comparison. The equivalent host fallback in `indentRichBlock` has the same problem. These commands visibly succeed but lose their formatting on reload; either persist a valid representation inside the field value or refuse unsupported host-level formatting.

- [P2] Exclude ancestor list items from caret-only commands — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-s6-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1860-1862
  For a caret inside a nested list item, `intersectsNode` also matches every ancestor `<li>`. Consequently, indent/outdent processes the containing items as well as the intended item: indenting `three` in `zero, one(two, three), four` also nests `one` under `zero`. The list-item filtering in `setRichTextAlign` similarly styles ancestors and changes unrelated descendants through inheritance. Resolve the actual selected items rather than treating ancestor containment as an independently selected item.

- [P2] Indent selected sibling items together — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-s6-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1929-1932
  When a selection covers adjacent list items, reverse-order nesting makes each later item a child of the previous selected item. Selecting `two` and `three` in a flat `one, two, three` list produces `one(two(three))`, rather than sibling items `one(two, three)` indented by one level. Move the selected sibling group into the same sublist instead of nesting each item independently.

- [P2] Preserve reading order when lifting a nested item — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-s6-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1908-1910
  Outdenting a nested item that has following siblings moves it after the holder while leaving those siblings inside the holder. For example, outdenting `two` from `one(two, three), four` produces the reading order `one, three, two, four`. Preserve document order by handling the trailing siblings when lifting the item, rather than silently moving their content ahead of it.

- [P2] Process plain blocks in mixed list-and-paragraph selections — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-s6-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1927-1935
  If a selection contains any list item, this branch skips every selected plain block and phrasing run. For example, indenting the whole region `<p>one</p><ul><li>two</li></ul>` changes only `two`, leaving `one` untouched. Outdent has the same mutually exclusive branching. Process selected plain blocks alongside list items, excluding only blocks already handled through their owning list item.

- [P2] Preserve block boundaries when removing code blocks — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-s6-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextCommands.ts:2113-2118
  Unwrapping moves each code block's children directly into the parent without a paragraph or separator. Converting `<p>one</p><p>two</p>` to code blocks and toggling them off produces `onetwo`, merging separate blocks into one word. Removing a code block between ordinary paragraphs can likewise join previously separated content. Restore an ordinary block wrapper so toggling code formatting does not destroy content boundaries.

- [P2] Check the full selection for existing code blocks — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-s6-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextCommands.ts:2013-2016
  The inline-code guard checks only selection endpoints. Selecting across a `<pre>` with both endpoints outside it, including a select-all range anchored on the region, bypasses the guard and lets `toggleRichInline` wrap the entire selection in `<code>`. For `<p>before</p><pre><code>code</code></pre><p>after</p>`, this creates an outer inline code element containing all three blocks. Check intersected code blocks across the full range before invoking the inline transformation.

## LLM review round 2 — agy fallback (codex usage-limited)

I reviewed `git diff origin/main...HEAD` (2 commits, 11 files, +1975/-9) against the repository guidelines.

### Findings

- **[NON-BLOCKING]** [richTextCommands.ts](WebUI/src/main/ts/assembly/richTextCommands.ts) (`convertBlockToCodeBlock`): When `points.startNode === block` and `points.startOffset >= code.childNodes.length` (e.g., a collapsed caret at the end of a block), `startNode` is remapped to `(pre, 0)` while `endNode` is remapped to `(pre, 1)`. That turns a collapsed end-of-block caret into a selection spanning the entire `<pre>` element. Consider remapping `startOffset` to `pre, 1` (or `code, code.childNodes.length`) to preserve the collapsed caret at the end.

### Summary

- **No `[BLOCK]` findings** (no data loss, security/XSS gaps, path portability defects, broken contracts, or missing tests/docs).
- **Security / sanitization**: `sanitizeStyleValue` properly allow-lists `text-align` to `left`/`center`/`right`/`justify`, bounds `padding-inline-start`/`padding-left` per unit (`100%`, `30em/rem`, `480px`), and drops `url(...)`, `expression(...)`, `javascript:`, `vbscript:`, `behavior:`, and `-moz-binding`.
- **Change-class completeness**:
  - Toolbar UI & commands: [RichTextToolbar.tsx](WebUI/src/main/ts/assembly/RichTextToolbar.tsx), [richTextCommands.ts](WebUI/src/main/ts/assembly/richTextCommands.ts), [messages.ts](WebUI/src/main/ts/assembly/messages.ts)
  - i18n (all 21 locales + parity test): [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx), [PSAssemblyAuthMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSAssemblyAuthMessagesTmxParityTest.java), [PSAssemblyRichTextIndentKeysTmxTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSAssemblyRichTextIndentKeysTmxTest.java)
  - Tests & QA: [RichTextToolbar.test.tsx](WebUI/src/test/ts/assembly/RichTextToolbar.test.tsx), [richTextCommands.test.ts](WebUI/src/test/ts/assembly/richTextCommands.test.ts), [assembly-richtext-align-code.spec.js](modules/perc-qa-automation/frontend/tests/assembly-richtext-align-code.spec.js)
  - Product docs: [active-assembly.md](product-docs/8.2/admin/active-assembly.md)
