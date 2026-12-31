## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/richTextCommands.ts:1479 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `richInlineState` cognitive=31 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.
The affected Vitest suites pass all 77 tests, but additional DOM reproductions expose selection loss, incorrect targeting, content reordering, and invalid table nesting in the new formatting commands.

Full review comments:

- [P2] Preserve the selection when replacing a format block — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1260-1263
  With `<p>First</p><p>Second</p>` and the caret in Second, choosing H2 moves the selection to the region element. Choosing H3 immediately afterward then formats both paragraphs through the whole-region fallback. Preserve and restore the selection endpoints around the DOM replacement so successive commands continue affecting the originally selected block.

- [P2] Distinguish bare-text carets from region-level fallback — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1153-1163
  For `before<p>middle</p>after`, placing the caret in `before` and choosing H2 changes middle instead, leaving the selected text untouched. Bare top-level text also has no block ancestor, so this condition incorrectly selects every existing format block and bypasses `wrapTopLevelPhrasingRun`. Restrict the region-anchor fallback to actual region endpoints and let bare-text selections reach the wrapping path.

- [P2] Wrap separate phrasing runs without changing content order — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1204-1207
  Without a selection, formatting `before<ul><li>middle</li></ul>after` produces `<h2>beforeafter</h2><ul><li>middle</li></ul>`. Filtering all phrasing children into one run moves trailing content ahead of intervening blocks, changing the document's reading order. Partition the children into contiguous runs and wrap each run in place.

- [P2] Treat tables as block children when excluding wrappers — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1121-1124
  For a region containing `<div><table>...</table></div>`, the explicit TABLE exclusion allows the enclosing DIV to be retagged as P or H2, producing invalid markup with a table inside a paragraph or heading. Paragraph markup is subsequently restructured when parsed again, so the saved document does not round-trip reliably. Keep table-containing wrappers out of the retaggable candidate set.

The focused toolbar and command suites pass all 81 tests, but mixed-content formatting, element-anchored selection preservation, and disabled-control Tab navigation remain incorrect.

Full review comments:

- [P2] Format selected bare text alongside existing blocks — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1368-1372
  When a region contains `before<p>middle</p>after` and all its contents are selected, choosing H2 produces `before<h2>middle</h2>after`: both selected bare-text runs remain unchanged. The phrasing-run wrapper only executes when no format blocks were found, so mixed selections cannot be formatted consistently. Process selected phrasing runs as well as existing blocks; the blockquote command has the same omission.

- [P2] Restore selection endpoints anchored on replaced blocks — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1331-1333
  If selection endpoints reference the block element itself, retagging detaches that element and this guard skips restoration. Reproducing with two paragraphs and `range.selectNodeContents(secondParagraph)`, converting the second paragraph to H2 collapses the selection onto the region; subsequently toggling Blockquote unexpectedly quotes both paragraphs. Map element-boundary endpoints onto the replacement block instead of restoring only endpoints whose original nodes survived.

- [P2] Move the roving Tab stop when Unlink becomes disabled — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/RichTextToolbar.tsx:278-279
  After focusing and activating Unlink, removing the link disables that button while `activeIndex` still points to it. Consequently the disabled button retains `tabIndex=0` and every enabled toolbar control has `tabIndex=-1`, leaving no toolbar entry point for subsequent Tab navigation. Reassign the active index to an enabled control whenever the current control becomes disabled, including when the editor selection changes.

The focused toolbar and command suites pass all 84 tests, but additional DOM reproductions expose formatting omissions, incorrect mixed-selection quote toggling, and selection loss after unlinking.

Full review comments:

- [P2] Collect phrasing runs inside mixed-content wrappers — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1180-1184
  With `<div>before<p>middle</p>after</div>` inside the editable region, placing the caret in `before` makes both block-format and blockquote commands return false. The DIV is excluded because it has a block child, while this helper only collects phrasing runs directly under the region. Collect runs within eligible nested wrappers too, so these controls can format the text containing the caret.

- [P2] Include selected bare runs when deciding whether to unquote — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1414-1418
  Selecting all of `<blockquote><p>one</p></blockquote>tail` and toggling Blockquote removes the existing quote and leaves `tail` untouched. The `every` check considers only format blocks, incorrectly treating this mixed selection as entirely quoted. Include intersecting unquoted phrasing runs in that decision so a mixed selection gains quoting rather than losing it.

- [P2] Restore the selection after removing link wrappers — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/assembly/richTextCommands.ts:1464-1469
  Unwrapping an anchor moves its text nodes and displaces the live caret, but this command does not restore selection endpoints as the new block commands do. For `<p>first</p><a href="https://a">link</a><p>last</p>`, unlinking with the caret inside `link` leaves it anchored on the region; choosing H2 next reformats both unrelated paragraphs instead of the unlinked text. Record and restore the endpoints around the unwrap operation.

